import { describe, expect, it } from "vitest";

import { acceptsSuggestion, sameText } from "./acceptsSuggestion.js";

describe("acceptsSuggestion (the backend's next_steps.accepts)", () => {
  it("accepts replies made only of accepting words, in English and German", () => {
    for (const text of ["Yes, please", "ok go on", "Sure!", "ja bitte", "Ja, bitte", "gerne weiter"]) {
      expect(acceptsSuggestion(text)).toBe(true);
    }
  });

  it("does not accept a question or an empty reply", () => {
    for (const text of ["And the stopping rule?", "yes but what is entropy", "", "let's"]) {
      expect(acceptsSuggestion(text)).toBe(false);
    }
  });

  it("compares option texts without case and punctuation", () => {
    expect(sameText("Review: Gini index (page 15)", "review gini index page 15")).toBe(true);
    expect(sameText("Review: Gini index", "Continue")).toBe(false);
  });
});
