import { Check } from "lucide-react";

export function RentalSteps({ step }: { step: 1 | 2 | 3 }) {
  return (
    <ol aria-label="Rental progress" className="rental-steps">
      {["Choose a car", "Review trip", "Request rental"].map((title, i) => (
        <li key={title} aria-current={step === i + 1 ? "step" : undefined} data-done={step > i + 1}>
          <span>{step > i + 1 ? <Check size={15} /> : i + 1}</span>{title}
        </li>
      ))}
    </ol>
  );
}
