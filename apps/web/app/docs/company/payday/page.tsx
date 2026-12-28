import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Shot } from "@/components/docs/Shot";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import runPayday from "@/components/docs/shots/run-payday.webp";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/company/payday");

export default function PaydayPage() {
  return (
    <DocPage
      href="/docs/company/payday"
      sections={{
        schedule: (
          <>
            <Steps>
              <Step title="Choose the day and the time">
                <p>
                  On the Payroll runs page, select <b>Pay now</b> in the dark bar under the run, so
                  that it changes to <b>On a payday</b>. Then select the day and the time when the
                  salaries go out, in your own time zone.
                </p>
                <Shot image={runPayday} alt="A run planned for a payday, with its date and time" />
              </Step>
              <Step title="Schedule it">
                <p>
                  Select <b>Schedule</b>, with the total on the button. Keep the page open until the
                  run says that its payments go out by themselves. After that you can close it.
                </p>
              </Step>
            </Steps>
            <Callout tone="tip">
              The total is already in your payroll contract, so nothing that you spend until the
              payday can stop the salaries. Only one run can be open, so you can start the next one
              after this one is paid or cancelled.
            </Callout>
          </>
        ),
        change: (
          <p>
            You cannot change a scheduled run. Select <b>Cancel run</b> at least two minutes before
            the payday, and the money returns to you. Then schedule a new one.
          </p>
        ),
        trouble: (
          <>
            <p>
              If the page says that the payment scheduler does not have the run, cancel it and
              schedule it again.
            </p>
            <p>
              Ten minutes after the payday, the Payroll runs page lets you pay whoever is still
              waiting. Select <b>Pay</b> and keep the page open. You have a week for that.
            </p>
          </>
        ),
      }}
    />
  );
}
