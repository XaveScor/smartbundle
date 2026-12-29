import { forwardRef, useState, type ReactNode } from "react";

export interface GreetingProps {
  name: string;
  mood?: "calm" | "excited";
  children?: ReactNode;
}

export const Greeting = forwardRef<HTMLDivElement, GreetingProps>(function Greeting(
  { name, mood = "calm", children },
  ref,
) {
  const [suffix] = useState(mood === "excited" ? "!" : ".");
  return (
    <div ref={ref} data-mood={mood}>
      <strong>
        Hello {name}{suffix}
      </strong>
      {children}
    </div>
  );
});

export { useState as useLibraryState } from "react";
export default Greeting;
