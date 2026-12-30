// Signature check results in plain words, shared by the Check signatures tool and PDF Detective.
import type { SigReport } from './sign-pdf';
import { t, currentLang } from '../i18n/i18n';

export type Verdict = 'ok' | 'warn' | 'bad';

/** The checks, one plain line each, so "nothing was changed" is never mistaken for "the signer is trusted". */
export function checks(s: SigReport): string[] {
  const at = s.signingTime ?? null, c = s.signer;
  // each line is one whole sentence, so every language can word it its own way
  const lines = [
    s.digestOk ? s.changedAfter ? t('The version that was signed is unchanged: yes') : t('Unchanged since signing: yes') : t('Unchanged since signing: no'),
    s.signatureOk === null ? t('Signature belongs to the certificate: could not be checked') : s.signatureOk ? t('Signature belongs to the certificate: yes') : t('Signature belongs to the certificate: no'),
  ];
  if (c) {
    // with no signing time in the signature, when it was signed is not known: the certificate is judged by today
    const date = c.notAfter.toLocaleDateString(currentLang()), expired = new Date() > c.notAfter;
    lines.push(!at
      ? (expired ? t('Certificate dates: signing time not given, expired {date}', { date }) : t('Certificate dates: signing time not given, valid until {date}', { date }))
      : at < c.notBefore || at > c.notAfter
        ? (expired ? t('Certificate dates: not valid when signed, expired {date}', { date }) : t('Certificate dates: not valid when signed, valid until {date}', { date }))
        : (expired ? t('Certificate dates: valid when signed, expired {date}', { date }) : t('Certificate dates: valid when signed, valid until {date}', { date })));
    lines.push(s.selfSigned ? t('Issuer: self-signed (it vouches for itself); not checked against trusted authorities')
      : s.issuedByIncluded === null && s.signatureOk ? t('Issuer: {issuer} (its certificate is not in the file); not checked against trusted authorities', { issuer: c.issuer })
      : s.issuedByIncluded === false ? t('Issuer: {issuer} (its certificate in the file does not match); not checked against trusted authorities', { issuer: c.issuer })
        : t('Issuer: {issuer}; not checked against trusted authorities', { issuer: c.issuer }));
  }
  if (s.notForSigning) lines.push(t('Use of the certificate: it is not made for signing'));
  if (s.weak) lines.push(t('Hash: {weak}, which is broken (it can be forged), so this signature is not trusted', { weak: s.weak }));
  lines.push(t('Revocation: not checked (that needs the internet)'));
  lines.push(t('Trusted timestamp: none checked'));
  if (s.attached === false) lines.push(t('Not part of the document\u2019s signature fields: these bytes only look like a signature'));
  if (s.mdp) lines.push(s.mdp === 1 ? t('Signer allowed after signing: no changes') : s.mdp === 2 ? t('Signer allowed after signing: filling in forms and signing') : t('Signer allowed after signing: filling in forms, signing and comments'));
  lines.push(s.changedAfter ? (s.mdp === 1 ? t('Changes after signing: yes, which this signer did not allow') : s.mdp ? t('Changes after signing: yes. Whether they are only of the kind this signer allowed is not checked: compare with the signed version') : t('Changes after signing: yes (what was signed is the version up to then)')) : t('Changes after signing: none'));
  return lines;
}

export function judge(s: SigReport): { verdict: Verdict; result: string; meaning: string } {
  const lines = checks(s).join('\n');
  if (s.weak && s.problem) return { verdict: 'bad', result: t('Broken hash'), meaning: `${s.problem}.` };
  /* a signature found to be tampered with before it could be read (text added into its unsigned space) */
  if (s.problem && !s.signer && s.signatureOk === false) return { verdict: 'bad', result: t('Not valid'), meaning: `${s.problem}.` };
  if (s.problem && !s.signer) return { verdict: 'warn', result: t('Cannot check'), meaning: `${s.problem}.` };
  if (!s.digestOk || s.signatureOk === false) return { verdict: 'bad', result: t('Not valid'), meaning: lines };
  if (s.signatureOk === null) return { verdict: 'warn', result: t('Cannot check'), meaning: `${t('It uses a kind of key or signature PDFBrick cannot check yet.')}\n${lines}` };
  if (s.attached === false) return { verdict: 'warn', result: t('Not attached'), meaning: lines };
  if (s.changedAfter && s.mdp === 1) return { verdict: 'bad', result: t('Changed against the signer\u2019s rule'), meaning: lines };
  if (s.weak) return { verdict: 'bad', result: t('Broken hash (not trusted)'), meaning: lines };
  const c = s.signer, at = s.signingTime ?? new Date();
  const notes = !s.signingTime || (c && (at < c.notBefore || at > c.notAfter)) || s.selfSigned || !s.issuedByIncluded || s.notForSigning || s.changedAfter || (c && new Date() > c.notAfter);
  /* (changed after it was signed: "intact" would say more than is known, though the signed version is still whole) */
  if (s.changedAfter) return { verdict: 'warn', result: t('Changed since it was signed'), meaning: lines };
  return { verdict: notes ? 'warn' : 'ok', result: notes ? t('Intact, with notes') : t('Intact'), meaning: lines };
}

export const sigRows = (sigs: SigReport[]) => sigs.map((s, i) => {
  const j = judge(s);
  const when = s.signingTime ? s.signingTime.toLocaleString(currentLang()) : '';
  return [`${i + 1}${s.reason ? `: ${s.reason}` : ''}${when ? ` (${when})` : ''}`, s.signer?.subject ?? (s.name || t('Unknown')), j.result, j.meaning];
});
