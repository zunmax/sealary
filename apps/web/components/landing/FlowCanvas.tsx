import { Icon } from "@/components/ui/Icon";
import { BEAM, wireAcross, wireDown, type FlowEdge, type FlowNode } from "./flow-layout";
import styles from "./FlowDiagram.module.css";

type FlowCanvasProps = {
  layout: "across" | "down";
  nodes: FlowNode[];
  edges: FlowEdge[];
  width: number;
  height: number;
};

/** One layout of the diagram; FlowDiagram.module.css shows "across" or "down" depending on the container's width. */
export function FlowCanvas({ layout, nodes, edges, width, height }: FlowCanvasProps) {
  const byId = new Map(nodes.map((n) => [n.id, n]));

  /** A node lights when the first light reaches it, or as the first one leaves it if none comes in. */
  const litAt = (id: string) => {
    const incoming = edges.filter((e) => e.to === id).map((e) => e.at + BEAM - 0.1);
    if (incoming.length) return Math.min(...incoming);
    const outgoing = edges.filter((e) => e.from === id).map((e) => e.at);
    return outgoing.length ? Math.min(...outgoing) : null;
  };

  return (
    <div
      className={styles.canvas}
      data-layout={layout}
      style={{ aspectRatio: `${width} / ${height}`, "--units": width } as React.CSSProperties}
    >
      <svg className={styles.wires} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {edges.map((edge) => {
          const a = byId.get(edge.from);
          const b = byId.get(edge.to);
          if (!a || !b) return null;
          const d =
            layout === "across"
              ? wireAcross(a.x + a.w / 2, a.y, b.x - b.w / 2, b.y)
              : wireDown(a.x, a.y + a.h / 2, b.x, b.y - b.h / 2);
          return (
            <g key={`${edge.from}-${edge.to}`}>
              <path d={d} className={edge.isStriped ? styles.striped : styles.wire} />
              <path
                d={d}
                pathLength={100}
                className={styles.beam}
                style={{ "--at": `${edge.at}s` } as React.CSSProperties}
              />
            </g>
          );
        })}
      </svg>
      {nodes.map((node) => {
        const at = litAt(node.id);
        return (
          <div
            key={node.id}
            aria-hidden="true"
            className={styles.node}
            data-hub={node.isHub}
            data-lit={at === null ? undefined : ""}
            style={
              {
                left: `${((node.x - node.w / 2) / width) * 100}%`,
                top: `${((node.y - node.h / 2) / height) * 100}%`,
                width: `${(node.w / width) * 100}%`,
                height: `${(node.h / height) * 100}%`,
                "--at": `${at ?? 0}s`,
              } as React.CSSProperties
            }
          >
            <span className={styles.icon}>
              <Icon icon={node.icon} />
            </span>
            <span className={node.isHub ? styles.hubLabel : styles.label}>{node.label}</span>
          </div>
        );
      })}
    </div>
  );
}
