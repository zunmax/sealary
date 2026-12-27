"use client";

import {
  Eye,
  EyeSlash,
  LockSimple,
  LockSimpleOpen,
  PencilSimple,
  PencilSimpleSlash,
} from "@phosphor-icons/react/ssr";
import { Switch } from "@/components/ui/Switch";
import { MCP_HOSTED } from "@/lib/stellar/config";
import { useAgent } from "./AgentProvider";
import styles from "./AgentAccessCard.module.css";

/** What AI agents may see and do, and who can read what passes between them and this tab. */
export function AgentAccessCard() {
  const {
    isOn,
    isReadOnly,
    setIsReadOnly,
    canSeeDetails,
    setCanSeeDetails,
    isEncrypted,
    setIsEncrypted,
  } = useAgent().settings;
  return (
    <div className="card">
      <div className="card-strip">What agents can do</div>
      <div className={`card-well ${styles.access}`}>
        <div className={styles.row}>
          <span>Read only</span>
          <Switch
            label="Let AI agents only read"
            isOn={isReadOnly}
            icon={isReadOnly ? PencilSimpleSlash : PencilSimple}
            onChange={setIsReadOnly}
          />
        </div>
        <p>
          {isReadOnly
            ? "Agents answer questions and cannot ask for a change or a payment."
            : "Agents can also ask for changes and payments, and you approve each one."}
        </p>
        <div className={styles.row}>
          <span>Show names and amounts</span>
          <Switch
            label="Show names and amounts to AI agents"
            isOn={canSeeDetails}
            icon={canSeeDetails ? Eye : EyeSlash}
            onChange={setCanSeeDetails}
          />
        </div>
        <p>
          {canSeeDetails
            ? "Agents see names, roles, salaries and private balances. The company behind the AI model gets them too."
            : "Agents see references such as @p-3fa92b instead of names. Private amounts and addresses stay hidden."}
        </p>
        {MCP_HOSTED && (
          <>
            <div className={styles.row}>
              <span>Encrypt agent messages</span>
              <Switch
                label="Encrypt messages between AI agents and this tab"
                isOn={isEncrypted}
                icon={isEncrypted ? LockSimple : LockSimpleOpen}
                onChange={(isWanted) => void setIsEncrypted(isWanted)}
              />
            </div>
            <p>
              {isEncrypted
                ? "A program on your computer encrypts what agents ask and get, so Sealary's server cannot read it. Claude on the web does not work with this."
                : "Sealary's server passes on what agents ask and get. It never saves it to disk, but it could read it."}
              {isOn && " Changing this makes a new key, so you have to connect your agent again."}
            </p>
          </>
        )}
        <dl className={styles.facts}>
          <div>
            <dt>Read the account</dt>
            <dd>Any time</dd>
          </div>
          <div>
            <dt>Change or pay anything</dt>
            <dd>{isReadOnly ? "Never" : "After you approve"}</dd>
          </div>
          <div>
            <dt>See your private keys</dt>
            <dd>Never</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
