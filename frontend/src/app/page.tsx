import Hero from "@/components/home/Hero";
import OpenBoards from "@/components/home/OpenBoards";
import Lifecycle from "@/components/home/Lifecycle";
import PriceSheet from "@/components/home/PriceSheet";
import { ButtonLink, Wrap } from "@/components/ui";

export default function Home() {
  return (
    <>
      <Hero />
      <OpenBoards />
      <Lifecycle />
      <PriceSheet />
      <section className="border-t border-ink bg-clock text-paper -mb-24">
        <Wrap className="py-20 sm:py-24 flex flex-col md:flex-row md:items-end md:justify-between gap-8">
          <h2 className="wide text-[34px] sm:text-[48px] font-bold leading-[1.02] max-w-[16ch]">
            Build a basket and put it on the clock.
          </h2>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/create" className="!bg-paper !text-ink hover:!bg-[#d7ddd5]">
              Create a duel
            </ButtonLink>
            <ButtonLink href="/leaderboard" variant="secondary" className="!border-paper !text-paper hover:!bg-paper hover:!text-ink">
              See the leaderboard
            </ButtonLink>
          </div>
        </Wrap>
      </section>
    </>
  );
}
