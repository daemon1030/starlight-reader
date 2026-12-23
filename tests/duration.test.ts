import { expect, it } from "vitest";
import { formatDuration } from "../src/shared/duration";
it("formats actual durations and carries rounding across minute boundaries",()=>{
  expect(formatDuration(0)).toBe("0.0초");
  expect(formatDuration(1234)).toBe("1.2초");
  expect(formatDuration(59999)).toBe("1분 0.0초");
  expect(formatDuration(73210)).toBe("1분 13.2초");
});
