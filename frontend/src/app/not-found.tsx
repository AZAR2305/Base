import { ButtonLink, Wrap } from "@/components/ui";

export default function NotFound() {
  return (
    <Wrap className="py-24 max-w-[640px]">
      <p className="font-mono text-[14px] text-ink-3">404</p>
      <h1 className="wide mt-2 text-[40px] font-bold leading-tight">No board at this address.</h1>
      <p className="mt-4 text-[17px] text-ink-2">The page you followed doesn&rsquo;t exist. The arena lists every duel on the contract.</p>
      <div className="mt-8 flex gap-3">
        <ButtonLink href="/duels">Go to the arena</ButtonLink>
        <ButtonLink href="/" variant="secondary">Home</ButtonLink>
      </div>
    </Wrap>
  );
}
