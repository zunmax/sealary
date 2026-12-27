import { PlayWhenVisible } from "@/components/motion/PlayWhenVisible";
import { DOWN_WIDTH, layoutDown, type FlowEdge, type FlowNode } from "./flow-layout";
import { FlowCanvas } from "./FlowCanvas";
import styles from "./FlowDiagram.module.css";

type FlowDiagramProps = {
  nodes: FlowNode[];
  edges: FlowEdge[];
  width: number;
  height: number;
  /** What the diagram shows, for screen readers. */
  label: string;
};

/** Nodes joined by wires, with lights that run along the wires and light each node as they reach it, on a loop. The loop
plays only while the diagram is on screen. A narrow container shows the same diagram top to bottom. */
export function FlowDiagram({ nodes, edges, width, height, label }: FlowDiagramProps) {
  const down = layoutDown(nodes);

  return (
    <PlayWhenVisible role="img" aria-label={label} className={styles.diagram}>
      <FlowCanvas layout="across" nodes={nodes} edges={edges} width={width} height={height} />
      <FlowCanvas
        layout="down"
        nodes={down.nodes}
        edges={edges}
        width={DOWN_WIDTH}
        height={down.height}
      />
    </PlayWhenVisible>
  );
}
