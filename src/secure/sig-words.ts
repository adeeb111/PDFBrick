// Signature check results in plain words, shared by the Check signatures tool and PDF Detective.
import type { SigReport } from './sign-pdf';

export type Verdict = 'ok' | 'warn' | 'bad';

export function judge(s: SigReport): { verdict: Verdict; result: string; meaning: string } {
  if (s.problem && !s.signer) return { verdict: 'warn', result: 'Cannot check', meaning: s.problem };
  if (!s.digestOk || s.signatureOk === false) return { verdict: 'bad', result: 'Not valid', meaning: 'The signed part of the file was changed after signing, or the signature does not belong to this certificate.' };
  if (s.signatureOk === null) return { verdict: 'warn', result: 'Cannot check', meaning: 'It uses a kind of key or signature PDFBrick cannot check yet.' };
  const notes: string[] = [];
  const at = s.signingTime ?? new Date();
  if (s.signer && (at < s.signer.notBefore || at > s.signer.notAfter)) notes.push('the certificate was not in its valid dates when signing');
  if (s.signer && new Date() > s.signer.notAfter) notes.push(`the certificate expired on ${s.signer.notAfter.toLocaleDateString()}`);
  if (s.selfSigned) notes.push('the certificate is self-signed (it vouches for itself)');
  else if (s.issuedByIncluded === false) notes.push('the issuer’s certificate in the file does not match');
  if (s.changedAfter) notes.push('the file was saved again after this signature; what was signed is the version up to then');
  const issuer = s.signer ? `Issued by ${s.signer.issuer}.` : '';
  if (notes.length) return { verdict: 'warn', result: 'Valid, with notes', meaning: `Unchanged since signing, but ${notes.join('; ')}. ${issuer}` };
  return { verdict: 'ok', result: 'Valid', meaning: `Unchanged since signing. ${issuer}` };
}

export const sigRows = (sigs: SigReport[]) => sigs.map((s, i) => {
  const j = judge(s);
  const when = s.signingTime ? s.signingTime.toLocaleString() : '';
  return [`${i + 1}${s.reason ? `: ${s.reason}` : ''}${when ? ` (${when})` : ''}`, s.signer?.subject ?? (s.name || 'Unknown'), j.result, j.meaning];
});
