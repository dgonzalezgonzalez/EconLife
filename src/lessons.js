import { LESSON_TARGETS } from "./economy.js";

export function lessonCards(state) {
  return Object.entries(LESSON_TARGETS).map(([id, target], index) => ({
    id,
    number: index + 1,
    title: titleFor(id),
    target,
    done: Boolean(state.lessons[id]),
    hint: hintFor(id)
  }));
}

function titleFor(id) {
  return {
    scarcity: "Scarcity",
    opportunity: "Opportunity Cost",
    supplyDemand: "Supply & Demand",
    incentives: "Incentives",
    inflation: "Inflation"
  }[id];
}

function hintFor(id) {
  return {
    scarcity: "Every day has limited cash, time, and attention.",
    opportunity: "Buying comfort can mean delaying food or leisure.",
    supplyDemand: "Low inventory pushes prices up; gluts pull them down.",
    incentives: "Taxes and public services change payoffs.",
    inflation: "Track broad prices, not one item."
  }[id];
}
