import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Facts } from "@/components/docs/Facts";
import { Fold } from "@/components/docs/Fold";
import { Shot } from "@/components/docs/Shot";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import convert from "@/components/docs/shots/convert.webp";
import convertBase from "@/components/docs/shots/convert-base.webp";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/company/money");

export default function CompanyMoneyPage() {
  return (
    <DocPage
      href="/docs/company/money"
      intro={
        <p>
          Salaries are paid from cUSDC, the private form of USDC. On the Wallet page you choose what
          you have, and your company gets cUSDC for it.
        </p>
      }
      sections={{
        convert: (
          <>
            <Steps>
              <Step title="Choose what you have">
                <p>
                  Open <b>Wallet</b>. If your wallet has USDC, there is nothing to choose. If it has
                  none yet, select the USDC button and then <b>Test XLM</b>, which buys test USDC
                  first. A new wallet gets 10,000 free test XLM.
                </p>
              </Step>
              <Step title="Convert it">
                <p>
                  Enter an amount. The form shows the fee and what your company gets. Select{" "}
                  <b>Convert to cUSDC</b> and approve it in your wallet.
                </p>
                <Shot image={convert} alt="The Convert form, turning 500 USDC into cUSDC" />
              </Step>
              <Step title="Check your money">
                <p>
                  <b>Your money</b> lists everything your company has. Once you have added
                  employees, it also shows under cUSDC how many paydays it is enough for.
                </p>
              </Step>
            </Steps>
            <Callout>
              Stellar shows the amount that you convert. Convert a round amount that covers several
              paydays, so it says nothing about one salary.
            </Callout>
            <Fold title="What is shielding?">
              <p>
                It is another word for converting USDC to cUSDC, and unshielding is the way back.
                Employees see these words on their Wallet page, and AI agents use them.
              </p>
            </Fold>
          </>
        ),
        cost: (
          <>
            <p>
              Sealary keeps 0.25% of the USDC that you convert to cUSDC, less what your company has
              paid in salary fees since. For example, you pay 10 people 3,000 USDC each, and convert
              just enough for it:
            </p>
            <Facts
              head={["", "First month", "Next month"]}
              rows={[
                { key: "amount", cells: ["You convert", "30,077.20 USDC", "30,075.19 USDC"] },
                { key: "convert", cells: ["0.25% of it", "75.19 USDC", "75.19 USDC"] },
                { key: "credit", cells: ["Salary fees of last month", "0", "2 USDC less"] },
                { key: "salaries", cells: ["10 salaries at 0.20", "2 USDC", "2 USDC"] },
                { key: "total", cells: ["You pay Sealary", "77.19 USDC", "75.19 USDC"] },
              ]}
            />
          </>
        ),
        bridge: (
          <>
            <p>
              You can also convert test USDC that is on <b>Base</b>, <b>Ethereum</b>,{" "}
              <b>Arbitrum</b> or <b>Arc</b>. You need an Ethereum wallet such as MetaMask with some
              test USDC in it.
            </p>
            <Steps>
              <Step title="Choose the network">
                <p>
                  On the Wallet page, select the USDC button, then the network that your USDC is on.
                  Select <b>Connect Ethereum wallet</b> and pick your wallet.
                </p>
                <Shot
                  image={convertBase}
                  alt="The Convert form, turning USDC on Base Sepolia into cUSDC"
                />
              </Step>
              <Step title="Convert it">
                <p>
                  Enter at least 1 USDC and check the fee, then select <b>Convert to cUSDC</b>. If
                  your Stellar wallet has never held USDC, it first asks you to add it. Your
                  Ethereum wallet then asks you to allow the amount, and after that to send it.
                </p>
              </Step>
              <Step title="Approve the last step in your Stellar wallet">
                <p>
                  The USDC usually arrives in your Stellar wallet within two minutes. Keep the page
                  open until then, because your Stellar wallet asks you to approve the last step.
                </p>
              </Step>
            </Steps>
            <Fold title="What does it cost?">
              <p>
                Sealary takes 0.1% of what arrives, and at least 0.20 USDC, and then the usual
                0.25%. Circle can take its own fee for a fast transfer. Your Ethereum wallet also
                pays a network fee. Arc takes it in USDC, so leave at least 0.10 USDC there.
              </p>
            </Fold>
            <Fold title="I closed the page before it was done">
              <p>
                Your USDC still arrives in your Stellar wallet, and <b>History</b> shows it until
                then. After that, enter the amount on the Wallet page and convert it.
              </p>
            </Fold>
            <Fold title="A transfer has not arrived">
              <p>
                When Circle is busy, a transfer can take up to about 20 minutes. If it is still
                waiting after that, open <b>History</b> and select <b>Deliver now</b>.
              </p>
            </Fold>
          </>
        ),
        withdraw: (
          <>
            <p>
              On the Wallet page, select <b>To USDC</b> to turn cUSDC back into USDC. It stays with
              your company until you <b>Send</b> it: choose it with the coin beside the amount and
              enter any Stellar address.
            </p>
            <p>
              Everyone can see the amount and the address. To take XLM out of your gas, select{" "}
              <b>Withdraw</b> on the Gas page.
            </p>
          </>
        ),
      }}
    />
  );
}
