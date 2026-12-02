// Signature check results in plain words, shared by the Check signatures tool and PDF Detective.
import type { SigReport } from './sign-pdf';

export type Verdict = 'ok' | 'warn' | 'bad';

/** The checks, one plain line each, so "nothing was changed" is never mistaken for "the signer is trusted". */
export function checks(s: SigReport): string[] {
  const yes = (b: boolean | null, y: string, n: string, u = 'could not be checked') => (b === null ? u : b ? y : n);
  const at = s.signingTime ?? null, c = s.signer;
  const lines = [
    `Unchanged since signing: ${s.digestOk ? 'yes' : 'no'}`,
    `Signature belongs to the certificate: ${yes(s.signatureOk, 'yes', 'no')}`,
  ];
  if (c) {
    // with no signing time in the signature, when it was signed is not known: the certificate is judged by today
    lines.push(`Certificate dates: ${!at ? 'signing time not given' : at < c.notBefore || at > c.notAfter ? 'not valid when signed' : 'valid when signed'}${new Date() > c.notAfter ? `, expired ${c.notAfter.toLocaleDateString()}` : `, valid until ${c.notAfter.toLocaleDateString()}`}`);
    lines.push(`Issuer: ${s.selfSigned ? 'self-signed (it vouches for itself)' : `${c.issuer}${s.issuedByIncluded === false ? ' (its certificate in the file does not match)' : ''}`}; not checked against trusted authorities`);
  }
  if (s.weak) lines.push(`Hash: ${s.weak}, which is broken (it can be forged), so this signature is not trusted`);
  lines.push('Revocation: not checked (that needs the internet)');
  lines.push('Trusted timestamp: none checked');
  if (s.attached === false) lines.push('Not part of the document\u2019s signature fields: these bytes only look like a signature');
  if (s.mdp) lines.push(`Signer allowed after signing: ${s.mdp === 1 ? 'no changes' : s.mdp === 2 ? 'filling in forms and signing' : 'filling in forms, signing and comments'}`);
  lines.push(`Changes after signing: ${s.changedAfter ? (s.mdp === 1 ? 'yes, which this signer did not allow' : 'yes (what was signed is the version up to then)') : 'none'}`);
  return lines;
}

export function judge(s: SigReport): { verdict: Verdict; result: string; meaning: string } {
  const lines = checks(s).join('\n');
  if (s.weak && s.problem) return { verdict: 'bad', result: 'Broken hash', meaning: `${s.problem}.` };
  /* a signature found to be tampered with before it could be read (text added into its unsigned space) */
  if (s.problem && !s.signer && s.signatureOk === false) return { verdict: 'bad', result: 'Not valid', meaning: `${s.problem}.` };
  if (s.problem && !s.signer) return { verdict: 'warn', result: 'Cannot check', meaning: `${s.problem}.` };
  if (!s.digestOk || s.signatureOk === false) return { verdict: 'bad', result: 'Not valid', meaning: lines };
  if (s.signatureOk === null) return { verdict: 'warn', result: 'Cannot check', meaning: `It uses a kind of key or signature PDFBrick cannot check yet.\n${lines}` };
  if (s.attached === false) return { verdict: 'warn', result: 'Not attached', meaning: lines };
  if (s.changedAfter && s.mdp === 1) return { verdict: 'bad', result: 'Changed against the signer\u2019s rule', meaning: lines };
  if (s.weak) return { verdict: 'bad', result: 'Broken hash (not trusted)', meaning: lines };
  const c = s.signer, at = s.signingTime ?? new Date();
  const notes = !s.signingTime || (c && (at < c.notBefore || at > c.notAfter)) || s.selfSigned || s.issuedByIncluded === false || s.changedAfter || (c && new Date() > c.notAfter);
  return { verdict: notes ? 'warn' : 'ok', result: notes ? 'Intact, with notes' : 'Intact', meaning: lines };
}

export const sigRows = (sigs: SigReport[]) => sigs.map((s, i) => {
  const j = judge(s);
  const when = s.signingTime ? s.signingTime.toLocaleString() : '';
  return [`${i + 1}${s.reason ? `: ${s.reason}` : ''}${when ? ` (${when})` : ''}`, s.signer?.subject ?? (s.name || 'Unknown'), j.result, j.meaning];
});
