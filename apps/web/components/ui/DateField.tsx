"use client";

import { useId } from "react";
import { DatePicker, type DayChoice } from "./DatePicker";
import { FieldLabel } from "./FieldLabel";
import field from "./Select.module.css";

/** A labelled field that picks a day from a calendar in the app's theme. */
export function DateField(props: DayChoice) {
  const id = useId();
  return (
    <div className="field">
      <FieldLabel id={`${id}-label`} htmlFor={id}>
        {props.label}
      </FieldLabel>
      <DatePicker {...props} id={id} labelId={`${id}-label`} className={`input ${field.field}`} />
    </div>
  );
}
