import React from 'react';
import { FlaskConical, Play, RotateCcw, Send } from 'lucide-react';

/** Tells students, before they start, that this challenge has a practice environment. */
export const PracticeCard: React.FC<{ filename: string; race?: boolean }> = ({ filename, race = false }) => {
  const rows = race
    ? [
        { icon: Play, title: 'Run practice', text: `runs ~/${filename} on the practice cases in ~/practice, the way grading does, and checks what it can. It never says whether an answer is right.` },
        { icon: RotateCcw, title: 'Reset sample', text: 'puts ~/practice back as it was, if your script changed it.' },
        { icon: Send, title: 'Submit for grading', text: 'when it works. Grading uses a case you have not seen.' },
      ]
    : [
        { icon: Play, title: 'Run practice', text: `runs ~/${filename} on this question's sample data, the way grading does, and shows what happened.` },
        { icon: RotateCcw, title: 'Reset sample', text: 'puts the sample data back, if your script changed it.' },
        { icon: Send, title: 'Submit for grading', text: 'when it works. Grading uses new values on a fresh machine.' },
      ];
  return (
    <section
      aria-labelledby="practice-card-title"
      className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/[0.07]"
    >
      <h3 id="practice-card-title" className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
        <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
        {race ? 'Practice cases included' : 'Practice environment included'}
      </h3>
      <p className="mt-1.5 text-sm leading-6 text-emerald-900/80 dark:text-emerald-100/80">
        {race
          ? 'Your workspace comes with sample cases for this module. Try your script on them as often as you like. Practice is never graded.'
          : 'Your workspace already has what this question describes: its files, users and commands, with sample values. Try your script on it as often as you like. Practice is never graded.'}
      </p>
      <ul className="mt-3 space-y-1.5">
        {rows.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex gap-2.5 text-sm leading-6 text-slate-700 dark:text-slate-300">
            <Icon className="mt-1 h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
            <span><span className="font-semibold text-slate-900 dark:text-white">{title}</span> {text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        The buttons are above the terminal once your workspace is running. You can also type <code className="font-mono">practice</code> there.
      </p>
    </section>
  );
};
