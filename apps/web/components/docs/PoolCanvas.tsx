import {
  Buildings,
  LockSimple,
  LockSimpleOpen,
  PaperPlaneTilt,
  SealCheck,
} from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { ACROSS, DOWN, type Route } from "./pool-layout";
import {
  CONTRACTS,
  PEOPLE,
  TAKER,
  TAKER_ACCOUNT,
  type Company,
  type StageId,
  type View,
} from "./pool-story";
import { PoolToken } from "./PoolToken";
import styles from "./SalaryPool.module.css";

type PoolCanvasProps = { direction: "across" | "down"; stage: StageId; view: View };

const COMPANIES: Company[] = ["A", "B"];
const HIDDEN = "•••••";
const PROOF = { width: 60, height: 26 };
/** How long after the one before it a salary leaves its company. */
const PAY_GAP_MS = 140;

/** SalaryPool.module.css moves things along these variables. */
const along = (route: Route) =>
  Object.fromEntries(
    route.flatMap(({ x, y }, i) => [
      [`--x${i}`, `${x}px`],
      [`--y${i}`, `${y}px`],
    ]),
  ) as React.CSSProperties;

/** One stage of the story. SalaryPool.module.css shows "across" or "down", depending on the width there is. */
export function PoolCanvas({ direction, stage, view }: PoolCanvasProps) {
  const layout = direction === "across" ? ACROSS : DOWN;
  const { heads, pool, relayer, slots, salary, wires, proof, exit } = layout;
  const isPublic = view === "What everyone sees";
  const isReceived = stage === "receive";
  /** Making the proof and handing it over does not touch Stellar, so a stranger sees none of it. */
  const isUnseen = isPublic && stage === "prove";
  const lit = (...stages: StageId[]) => (stages.includes(stage) && !isUnseen ? "" : undefined);

  const tokenText = (name: string) => {
    if (!isPublic) return name;
    return stage === "relay" || isReceived ? "?" : HIDDEN;
  };

  const taker = PEOPLE.findIndex(({ name }) => name === TAKER);
  const takerSlot = slots[PEOPLE[taker]?.slot ?? 0] ?? exit[0];
  const takerMoney = layout.people[taker]?.money ?? exit[1];
  const proofRoute = stage === "prove" ? proof.prove : proof.relay;

  return (
    <svg
      className={styles.canvas}
      data-direction={direction}
      data-stage={stage}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      aria-hidden="true"
    >
      <text className={styles.head} {...heads.companies}>
        {isPublic ? "Payroll contracts" : "Companies"}
      </text>
      <text className={styles.head} {...heads.pool} textAnchor="middle">
        Shared pool
      </text>
      <text className={styles.head} {...heads.people}>
        {isPublic ? "Accounts" : "Employees"}
      </text>

      {COMPANIES.map((company) => (
        <path key={company} d={wires.pay[company]} className={styles.wire} data-lit={lit("pay")} />
      ))}
      <path d={wires.prove} className={styles.wire} data-lit={lit("prove")} />
      <path d={wires.relay} className={styles.wire} data-lit={lit("relay")} />
      <path d={wires.receive} className={styles.wire} data-lit={lit("receive")} />

      {COMPANIES.map((company) => {
        const { card, rows } = layout.companies[company];
        const staff = PEOPLE.filter((person) => person.company === company);
        const titleY = (card.y + (rows[0]?.y ?? card.y)) / 2;
        return (
          <g key={company}>
            <rect
              className={styles.box}
              data-lit={lit("pay")}
              x={card.x}
              y={card.y}
              width={card.w}
              height={card.h}
              rx={14}
            />
            <g
              className={styles.companyIcon}
              data-company={company}
              transform={`translate(${card.x + 12} ${titleY - 8})`}
            >
              <Icon icon={Buildings} size={16} />
            </g>
            <text className={styles.name} x={card.x + 36} y={titleY}>
              {isPublic ? CONTRACTS[company] : `Company ${company}`}
            </text>
            {rows.map((row, i) => (
              <g key={staff[i]?.name}>
                <rect
                  className={styles.row}
                  x={row.x}
                  y={row.y}
                  width={row.w}
                  height={row.h}
                  rx={8}
                />
                <text className={styles.name} x={row.x + 10} y={row.y + row.h / 2}>
                  {isPublic ? "?" : staff[i]?.name}
                </text>
                <text
                  className={styles.amount}
                  x={row.x + row.w - 10}
                  y={row.y + row.h / 2}
                  textAnchor="end"
                >
                  {isPublic ? HIDDEN : staff[i]?.salary}
                </text>
              </g>
            ))}
          </g>
        );
      })}

      <rect
        className={styles.pool}
        data-lit={lit("pay", "relay", "receive")}
        x={pool.x}
        y={pool.y}
        width={pool.w}
        height={pool.h}
        rx={22}
      />
      {/** The key shows the number anew once the salaries of a stage have arrived. */}
      <text key={`count ${stage}`} className={`${styles.note} ${styles.count}`} {...layout.count}>
        {isReceived ? "5 salaries wait" : "6 salaries wait"}
      </text>

      <rect
        className={styles.box}
        data-lit={lit("prove", "relay")}
        x={relayer.x}
        y={relayer.y}
        width={relayer.w}
        height={relayer.h}
        rx={14}
      />
      <g
        className={styles.relayerIcon}
        transform={`translate(${relayer.x + 12} ${relayer.y + relayer.h / 2 - 9})`}
      >
        <Icon icon={PaperPlaneTilt} size={18} />
      </g>
      <text
        className={styles.name}
        x={relayer.x + 38}
        y={relayer.y + relayer.h / 2 - (direction === "across" ? 8 : 0)}
      >
        Relayer
      </text>
      {direction === "across" && (
        <text className={styles.note} x={relayer.x + 38} y={relayer.y + relayer.h / 2 + 9}>
          pays the fee
        </text>
      )}

      {PEOPLE.map((person, i) => {
        const place = layout.people[i];
        if (!place) return null;
        const { box, name, money } = place;
        const isTaker = person.name === TAKER;
        const publicName = isTaker && isReceived ? TAKER_ACCOUNT : "?";
        return (
          <g key={person.name}>
            <rect
              className={styles.box}
              data-lit={isTaker ? lit("prove", "receive") : undefined}
              x={box.x}
              y={box.y}
              width={box.w}
              height={box.h}
              rx={12}
            />
            <text className={styles.name} {...name} textAnchor="middle">
              {isPublic ? publicName : person.name}
            </text>
            <rect
              className={styles.place}
              x={money.x - salary.w / 2}
              y={money.y - salary.h / 2}
              width={salary.w}
              height={salary.h}
              rx={salary.h / 3}
            />
          </g>
        );
      })}

      {PEOPLE.map((person, i) => {
        const slot = slots[person.slot];
        const row = layout.companies[person.company].rows[i % 3];
        if (!slot || !row) return null;
        const start = { x: row.x + row.w / 2, y: row.y + row.h / 2 };
        /** A stranger sees all six stay, because the list on Stellar does not mark the one that was taken. */
        const isGone = person.name === TAKER && isReceived && !isPublic;
        return (
          <g
            key={person.name}
            className={styles.paid}
            data-gone={isGone || undefined}
            style={{
              ...along([start, start, slot, slot]),
              animationDelay: `${person.slot * PAY_GAP_MS}ms`,
            }}
          >
            <PoolToken
              icon={LockSimple}
              text={tokenText(person.name)}
              width={salary.w}
              height={salary.h}
              company={person.company}
            />
          </g>
        );
      })}

      {/** The key starts the movement again when the next stage moves the same thing. */}
      {stage !== "pay" && !isUnseen && (
        <g
          key={stage}
          className={isReceived ? styles.rests : styles.moves}
          style={along(proofRoute)}
        >
          <PoolToken icon={SealCheck} text="Proof" {...PROOF} isProof />
        </g>
      )}
      {isReceived && (
        <g
          key={view}
          className={styles.moves}
          style={along([isPublic ? exit[0] : takerSlot, ...exit, takerMoney])}
        >
          <PoolToken
            icon={isPublic ? LockSimple : LockSimpleOpen}
            text={isPublic ? HIDDEN : (PEOPLE[taker]?.salary ?? "")}
            width={salary.w}
            height={salary.h}
            company={isPublic ? undefined : PEOPLE[taker]?.company}
          />
        </g>
      )}
    </svg>
  );
}
