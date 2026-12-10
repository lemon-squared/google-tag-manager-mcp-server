import { z } from "zod";
import { ParameterSchema } from "./parameter-schema";

export const ConditionSchema = z.object({
  parameter: z
    .array(ParameterSchema)
    .optional()
    .describe(
      "A list of named parameters (key/value), depending on the condition's type."
    ),
  type: z
    .string()
    .describe("The type of operator for this condition (ConditionType enum)."),
});
