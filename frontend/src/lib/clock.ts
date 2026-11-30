import type { Duel, Leg } from "./api";
import { lineup, resultNotation } from "./format";

/** What a chess-clock face shows for one side of a duel. */
export interface ClockSide {
  side: "white" | "black";
  returnBps: number | null;
  legs: { symbol: string; weightBps: number }[];
  player: string | null;
}

export interface ClockState {
  duelId: number | null;
  white: ClockSide;
  black: ClockSide;
  /** unix seconds; null when not running */
  endsAt: number | null;
  leader: "white" | "black" | "tie" | null;
  result: string | null;
  sample: boolean;
  asOf: number | null;
  status: Duel["status"] | "SAMPLE";
}

const legsOf = (legs: Leg[]) => lineup(legs).map((l) => ({ symbol: l.symbol, weightBps: l.weightBps }));

export function clockFromDuel(d: Duel): ClockState {
  const wRet = d.status === "SETTLED" ? d.creatorReturnBps : (d.live?.creatorReturnBps ?? null);
  const bRet = d.status === "SETTLED" ? d.opponentReturnBps : (d.live?.opponentReturnBps ?? null);
  let leader: ClockState["leader"] = null;
  if (wRet != null && bRet != null) leader = wRet > bRet ? "white" : bRet > wRet ? "black" : "tie";
  return {
    duelId: d.id,
    white: { side: "white", returnBps: wRet, legs: legsOf(d.creatorIndex), player: d.creator },
    black: { side: "black", returnBps: bRet, legs: legsOf(d.opponentIndex), player: d.opponent },
    endsAt: d.status === "ACTIVE" ? d.endTime : null,
    leader,
    result: resultNotation(d),
    sample: false,
    asOf: d.live?.asOf ?? null,
    status: d.status,
  };
}

/** Labelled sample shown only when the API has no live duel to put on the clock. */
export function sampleClock(): ClockState {
  return {
    duelId: null,
    white: {
      side: "white",
      returnBps: 149,
      legs: [
        { symbol: "AAPLc", weightBps: 4000 },
        { symbol: "TSLAc", weightBps: 3000 },
        { symbol: "NVDAc", weightBps: 2000 },
        { symbol: "METAc", weightBps: 1000 },
      ],
      player: null,
    },
    black: {
      side: "black",
      returnBps: -32,
      legs: [
        { symbol: "MSFTc", weightBps: 5000 },
        { symbol: "GOOGLc", weightBps: 3000 },
        { symbol: "AMZNc", weightBps: 2000 },
      ],
      player: null,
    },
    endsAt: Math.floor(Date.now() / 1000) + 4 * 3600 + 12 * 60,
    leader: "white",
    result: null,
    sample: true,
    asOf: null,
    status: "SAMPLE",
  };
}
