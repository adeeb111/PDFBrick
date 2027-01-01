// A Terminal command typed in Ask: "$ grep -i total *" as it is typed, "run the Invoices workflow" and "open the redact
// tool" as the command that does it. It runs here, on the page, only from words you typed: MindBot cannot run one.
import type { Reply, Sources } from './chat';

export async function ownCommand(text: string, src: Pick<Sources, 'shell' | 'why' | 'attached'>): Promise<Reply | null> {
  if (!src.shell) return null;
  const run = async (line: string, why: string): Promise<Reply> => { src.why?.push(why); return { kind: 'shell', line, ...await src.shell!(line) }; };
  /* ("$500 a month" is an amount, not a command) */
  const typed = /^\s*(?:\$\s*(?![\s\d.,])|>\s*|run\s+`)(.+?)`?\s*$/s.exec(text);
  if (typed) return run(typed[1].trim(), 'Read as a Terminal command: run as typed, with the Terminal\'s files and limits.');
  if (src.attached.length) return null;
  const flow = /^\s*(?:please\s+)?(?:run|start)\s+(?:my\s+|the\s+)?["“]?(.+?)["”]?\s+(?:workflow|flow)\b(?:\s+on\s+(?:this|these|the open)\s+files?)?\s*[.!]?$/i.exec(text);
  if (flow) { const line = `flow ${JSON.stringify(flow[1])} /files/*`; return run(line, `Read as a workflow to run: ${line}`); }
  const tool = /^\s*(?:please\s+)?(?:open|use|start|show)\s+(?:the\s+)?(.+?)\s+tool\s*[.!]?$/i.exec(text);
  const hit = tool && (await import('../tools/registry')).findTools(tool[1])[0];
  return hit ? run(`tool ${hit.id}`, `Read as a tool to open: tool ${hit.id}`) : null;
}
