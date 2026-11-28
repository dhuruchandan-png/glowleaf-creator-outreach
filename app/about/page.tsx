/* eslint-disable @next/next/no-img-element */
const RULES = [
  "Every creator is first offered their standard fee.",
  "If they ask for more, up to the approved maximum, we agree.",
  "If they ask for more than the maximum, we come back once with the maximum and never go above it, whatever they say about audience or other offers.",
  "If they still want more, we politely say no.",
  "A deal exists only when a creator clearly says yes to a specific fee.",
  "Exclusivity, reuse in ads or any other term outside the brief: we neither agree nor refuse. The brand manager gets ESCALATION [INV-xxx] and a neutral holding note goes to the creator.",
  "An unclear reply gets one clarification email. Still unclear counts as no.",
  "No reply gets one reminder. Still nothing becomes NO_RESPONSE and the creator is never contacted again.",
  "A creator who asks not to be emailed is never emailed again.",
  "Every email subject starts with the invite ID, e.g. [INV-001]. The only fixed exceptions are ESCALATION [INV-xxx] and Creator outreach summary.",
  "When every invitation is final, the manager gets one summary email.",
  "A file with any problem is rejected as a whole: the manager is told exactly what is wrong and nothing goes to creators.",
];
const ASSUMPTIONS = [
  "“I can do it for 12000” (with max 14000) is a clear yes to 12000, so it is CONFIRMED at 12000.",
  "A fee below standard (“I can do 8000”) is CONFIRMED at that fee.",
  "Accepting the fee but adding exclusivity or ad-use terms is ESCALATED, never CONFIRMED.",
  "An opt-out beats everything, including an acceptance in the same message.",
  "Questions about details already in the brief get the clarification email, which restates them.",
  "Escalated invitations count as dealt with for the summary; their fee shows as “-”.",
  "A question that mentions a fee is not a commitment; it gets the clarification email.",
  "Replies after an invitation is final are stored and shown but never answered; an opt-out in one still blocks future email.",
  "An unreadable file or wrong file type returns 400 with no campaign. Any roster problem returns 422 and saves a REJECTED campaign.",
];
export default function About() {
  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-bold">About</h1>
      <p className="max-w-2xl">AI reads replies. Code decides. Templates speak. People decide everything outside the pre-approved fee range.</p>
      <img src="/component-map.png" alt="Glowleaf Creator Outreach component map" className="card w-full p-2" />
      <section><h2 className="font-bold mb-2">The rules</h2><ol className="list-decimal pl-5 space-y-1 text-sm max-w-3xl">{RULES.map((r) => <li key={r}>{r}</li>)}</ol></section>
      <section><h2 className="font-bold mb-2">Assumptions</h2><ul className="list-disc pl-5 space-y-1 text-sm max-w-3xl">{ASSUMPTIONS.map((r) => <li key={r}>{r}</li>)}</ul></section>
    </div>
  );
}
