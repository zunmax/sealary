/** An amount's length in characters, which sets its size on a narrow screen; an empty field shows "0". */
export const lengthStyle = (text: string) =>
  ({ "--length": Math.max(text.length, 1) }) as React.CSSProperties;
