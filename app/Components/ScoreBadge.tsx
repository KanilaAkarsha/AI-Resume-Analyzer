import React from 'react';

interface ScoreBadgeProps {
  score: number;
}

const ScoreBadge = ({ score }: ScoreBadgeProps) => {
  let label = '';
  let bgColor = '';
  let textColor = '';

  if (score > 70) {
    label = 'Strong';
    bgColor = 'bg-badge-green';
    textColor = 'text-green-600';
  } else if (score > 49) {
    label = 'Good Start';
    bgColor = 'bg-badge-yellow';
    textColor = 'text-yellow-600';
  } else {
    label = 'Needs Work';
    bgColor = 'bg-badge-red';
    textColor = 'text-red-600';
  }

  return (
    <div className={`px-2 py-1 rounded-full ${bgColor} inline-block`}>
      <p className={textColor}>{label}</p>
    </div>
  );
};

export default ScoreBadge;
