import React, {type FormEvent, useState} from "react";
import NavBar from "~/Components/NavBar";
import FileUploader from "~/Components/FileUploader";
import {usePuterStore} from "~/lib/puter";
import {useNavigate} from "react-router"
import {convertPdfToImage} from "~/lib/pdf2image";
import {generateUUID} from "~/lib/utils";
import {prepareInstructions} from "../../constants";

const upload = () => {
  const [isProcessing, setIsProcessing] = useState(false);
  const navigate = useNavigate();
  const {auth, isLoading, fs, ai, kv} = usePuterStore();
  const [statusText, setStatusText] = useState('');
  const handleAnalyze = async ({companyName, jobTitle, jobDescription, file} : {companyName: string, jobTitle: string, jobDescription: string, file: File}) => {
    setIsProcessing(true);
    setStatusText("Uploading the file ...");
    
    const retry = async <T,>(fn: () => Promise<T>, retries = 2, delay = 1000): Promise<T> => {
        try {
            return await fn();
        } catch (error) {
            if (retries === 0) throw error;
            console.warn(`Operation failed, retrying in ${delay}ms...`, error);
            await new Promise(resolve => setTimeout(resolve, delay));
            return retry(fn, retries - 1, delay * 2);
        }
    };

    let uploadedFile;
    try {
        uploadedFile = await retry(() => fs.upload([file]));
    } catch (err: any) {
        console.error("Upload error:", err);
        setIsProcessing(false);
        return setStatusText(`Error: failed to upload file: ${err.message || 'Network timeout'}`);
    }

    if(!uploadedFile){
      setIsProcessing(false);
      return setStatusText("Error: failed to upload file");
    }

    setStatusText("Converting to image...");
    const imageFile = await convertPdfToImage(file);
    if(!imageFile.file){
        console.error("PDF Conversion error:", imageFile.error);
        setIsProcessing(false);
        return setStatusText(`Error: failed to convert Pdf to image: ${imageFile.error || 'Unknown error'}`);
    }

    setStatusText("Uploading the image ...");
    let uploadedImage;
    try {
        uploadedImage = await retry(() => fs.upload([imageFile.file!]));
    } catch (err: any) {
        console.error("Image upload error:", err);
        setIsProcessing(false);
        return setStatusText(`Error: failed to upload Image: ${err.message || 'Network timeout'}`);
    }

    if(!uploadedImage){
        setIsProcessing(false);
        return setStatusText("Error: failed to upload Image");
    }

    setStatusText("Preparing data ...");

    const uuid = generateUUID();

    const data = {
        id: uuid,
        resumePath: uploadedFile.path,
        imagePath: uploadedImage.path,
        companyName,
        jobTitle,
        jobDescription,
        feedback: " ",
    }

    try {
        await retry(() => kv.set(`resume:${uuid}`, JSON.stringify(data)));
    } catch (err: any) {
        console.error("KV storage error:", err);
        setIsProcessing(false);
        return setStatusText(`Error: failed to save data: ${err.message || 'Network timeout'}`);
    }

    setStatusText("Analyzing data ...");
    console.log("Starting AI analysis for:", uploadedFile.path);

    try {
        const feedback = await retry(() => ai.feedback(
            uploadedFile.path!,
            prepareInstructions({jobTitle,jobDescription})
        ));

        console.log("AI Feedback response received:", feedback);

        if(!feedback){
            console.error("AI Feedback returned null or undefined");
            setIsProcessing(false);
            return setStatusText("Error: failed to analyze resume");
        }

        const feedbackText = typeof feedback.message.content === "string"
            ? feedback.message.content
            : feedback.message.content[0].text;
        
        console.log("Extracted feedback text:", feedbackText);
        
        // Strip markdown code blocks if present
        let cleanedFeedback = feedbackText.trim();
        if (cleanedFeedback.startsWith("```")) {
            const lines = cleanedFeedback.split("\n");
            // Remove the first line (e.g., ```json) and the last line (e.g., ```)
            if (lines.length >= 2) {
                cleanedFeedback = lines.slice(1, -1).join("\n").trim();
            }
        }

        try {
            data.feedback = JSON.parse(cleanedFeedback);
        } catch (parseError) {
            console.error("Failed to parse AI response as JSON:", parseError);
            console.log("Cleaned feedback text that failed parsing:", cleanedFeedback);
            setIsProcessing(false);
            return setStatusText("Error: AI returned invalid data format");
        }

        await retry(() => kv.set(`resume:${uuid}`, JSON.stringify(data)));
        setStatusText("Analysis completed, redirecting ...");



        console.log("Final data saved to KV:", data);

        navigate(`/resume/${uuid}`);
    } catch (error: any) {
        console.error("AI Analysis error details:", {
            message: error.message,
            stack: error.stack,
            error
        });
        setStatusText(`Error: ${error.message || 'failed to analyze resume'}. Please check your connection and try again.`);
        setIsProcessing(false);
    }
  }
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget.closest("form");
      if(!form) return;
      const formData = new FormData(form);

      const companyName = formData.get("company-name") as string;
      const jobTitle = formData.get("job-title") as string;
      const jobDescription = formData.get("job-description") as string;

      if(!file){
        return;
      }
      handleAnalyze({companyName, jobTitle, jobDescription, file});

  }
  const [file, setFile] = useState<File | null>(null);
  const handleFileSelect = (file : File | null) => {
    setFile(file);
  }
  return (
      <main className="bg-[url('images/bg-main.svg')] bg-cover">
         <NavBar />
    <section className="main-section">
      <div className="page-heading py-16">
        <h1>Smart feedback for your dream job</h1>
        {isProcessing? (<>
              <h2>{statusText}</h2>
              <img src="/images/resume-scan.gif" className="w-full" />
            </>
        ): (
            <h2>Drop your resume for an ATS score and improvement tips</h2>
        )}
        {!isProcessing && (
            <form id="upload-form" onSubmit={handleSubmit} className="flex flex-col gap-4 mt-8">
                <div className="form-div">
                  <label htmlFor="company-name">Company Name</label>
                  <input id="company-name" type="text" name="company-name" placeholder="Company Name" />
                </div>
                  <div className="form-div">
                  <label htmlFor="job-title">Job Title</label>
                  <input id="job-title" type="text" name="job-title" placeholder="Job Title" />
                  </div>
                    <div className="form-div">
                    <label htmlFor="job-description">Job Description</label>
                  <textarea rows={5} id="job-description" name="job-description" placeholder="Job Description" />
                </div>

              <div className="form-div">
                <label htmlFor="uploader">Upload Resume</label>
                <FileUploader onFileSelect={handleFileSelect} />
              </div>

              <button className="primary-button" type="submit">Analyze Resume</button>

            </form>
        )}
      </div>
    </section>

  </main>);
};
export default upload;