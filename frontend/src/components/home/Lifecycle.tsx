import { Wrap } from "../ui";

const STATES = [
  {
    state: "Open",
    call: "createDuel",
    who: "White",
    body: "Pick 3–8 stocks, weights in basis points summing to 100%, a USDC stake and a clock length. The stake goes into escrow until someone accepts.",
  },
  {
    state: "On the clock",
    call: "joinDuel",
    who: "Black",
    body: "A challenger matches the stake with their own basket. Start prices for both baskets are read from Chainlink in that same transaction.",
  },
  {
    state: "Settled",
    call: "settleDuel",
    who: "Anyone",
    body: "After the end time the contract reads end prices itself and pays the higher weighted return the pot minus 2%. A keeper calls it within about 20 seconds; you can too.",
  },
];

export default function Lifecycle() {
  return (
    <section className="py-20 sm:py-28 bg-paper border-y border-rule" aria-labelledby="life-h">
      <Wrap>
        <div className="max-w-[640px]">
          <h2 id="life-h" className="wide text-[30px] sm:text-[38px] font-bold leading-[1.05]">
            How a duel runs, call by call
          </h2>
          <p className="mt-3 text-[16px] text-ink-2 leading-relaxed">
            No admin key and no backend-submitted results. Every step is a public function on the IndexDuel contract.
          </p>
        </div>

        <ol className="mt-12 grid md:grid-cols-3 border-t border-ink">
          {STATES.map((s, i) => (
            <li key={s.state} className={`pt-6 pb-8 md:pr-8 ${i > 0 ? "md:pl-8 md:border-l border-rule" : ""} border-b md:border-b-0 border-rule`}>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[20px] font-bold">{s.state}</span>
                <span className="text-[12px] text-ink-3">{s.who}</span>
              </div>
              <code className="mt-2 inline-block font-mono text-[13px] bg-ground px-1.5 py-0.5 border border-rule">{s.call}()</code>
              <p className="mt-4 text-[15px] leading-relaxed text-ink-2">{s.body}</p>
            </li>
          ))}
        </ol>

        <div className="mt-8 grid sm:grid-cols-2 gap-x-10 gap-y-3 text-[14px] text-ink-2 leading-relaxed">
          <p>
            <span className="font-semibold text-ink">Nobody joins?</span> The duel stays open. White can cancel any time before someone joins and gets the full stake back.
          </p>
          <p>
            <span className="font-semibold text-ink">Oracle outage?</span> If prices stay stale through the grace period,{" "}
            <code className="font-mono text-[13px]">refundDuel</code> returns both stakes. Funds can&rsquo;t get stuck.
          </p>
        </div>
      </Wrap>
    </section>
  );
}
