"use client";

import { Check, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Field, Select, TextInput } from "@/components/ui/forms";
import { isCorrect, practiceTest, type Question } from "@/lib/calc/practice";

const SIZES = [5, 10, 20];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** A timed calculation test, made and marked in the browser: no account and no data service needed. */
export function CalculationTest() {
  const [size, setSize] = useState(10);
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [done, setDone] = useState(false);
  const result = useRef<HTMLHeadingElement>(null);

  const running = questions !== null && !done;
  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    const t = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [running]);
  useEffect(() => {
    if (done) result.current?.focus();
  }, [done]);

  function start() {
    setQuestions(practiceTest(Math.floor(Math.random() * 2 ** 32), size));
    setAnswers(Array(size).fill(""));
    setSeconds(0);
    setDone(false);
  }

  if (!questions)
    return (
      <div className="card max-w-md space-y-4 p-4">
        <Field id="test-size" label="Number of questions">
          <Select id="test-size" value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {SIZES.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </Select>
        </Field>
        <Button onClick={start}>Start the test</Button>
      </div>
    );

  const score = questions.filter((q, i) => isCorrect(answers[i], q.answer)).length;
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        setDone(true);
      }}
    >
      {done ? (
        <div className="card space-y-3 p-4">
          <h2 ref={result} tabIndex={-1} className="text-xl font-semibold outline-none">
            {score} of {questions.length} correct in {clock(seconds)}
          </h2>
          <Button type="button" onClick={start}>
            New test
          </Button>
        </div>
      ) : (
        <p className="tabular text-sm text-muted">Time {clock(seconds)}</p>
      )}
      <ol className="space-y-3">
        {questions.map((q, i) => {
          const right = isCorrect(answers[i], q.answer);
          return (
            <li key={q.text} className="card space-y-3 p-4">
              <p className="text-sm text-muted">
                {i + 1}. {q.topic}
              </p>
              <p className="max-w-prose">{q.text}</p>
              <div className="max-w-56">
                <Field id={`q-${i}`} label={`Answer in ${q.unit}`}>
                  <TextInput
                    id={`q-${i}`}
                    inputMode="decimal"
                    autoComplete="off"
                    readOnly={done}
                    value={answers[i]}
                    onChange={(e) =>
                      setAnswers((a) => a.map((x, k) => (k === i ? e.target.value : x)))
                    }
                  />
                </Field>
              </div>
              {done && (
                <div className="space-y-1 text-sm">
                  <p className={`flex items-center gap-1 ${right ? "text-ok" : "text-danger"}`}>
                    {right ? (
                      <Check size={16} aria-hidden="true" />
                    ) : (
                      <X size={16} aria-hidden="true" />
                    )}
                    {right ? "Correct" : `The answer is ${q.answer} ${q.unit}`}
                  </p>
                  {q.steps.map((s) => (
                    <p key={s} className="text-muted [overflow-wrap:anywhere]">
                      {s}
                    </p>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {!done && <Button type="submit">Check my answers</Button>}
    </form>
  );
}
