import{t as e}from"./steps-DPA1ef-V.js";var t=e=>`${e.replace(/[\\/:*?"<>|]+/g,` `).trim()||`workflow`}.flow.json`;function n(e){return JSON.stringify({pdfbrick:`workflow`,v:1,name:e.name,steps:e.steps},null,2)+`
`}function r(t){let n;try{n=JSON.parse(t)}catch{throw Error(`not a workflow file (it is not JSON)`)}let r=n;if(!r||r.pdfbrick!==`workflow`||!Array.isArray(r.steps))throw Error(`not a PDFBrick workflow file`);if(r.steps.length>50)throw Error(`a workflow has at most 50 steps`);if(!r.steps.length)throw Error(`the workflow has no steps: add one in Workflow Studio and export it again`);let i=r.steps.map((t,n)=>{let r=t,i=e.find(e=>e.id===r?.step);if(!i)throw Error(`step ${n+1} is not a Workflow Studio step (${String(r?.step).slice(0,40)})`);if(i.id===`protect`)throw Error(`step ${n+1} (${i.label}) cannot run from a workflow file: its password is never saved. Run this workflow in Workflow Studio`);let a={...i.defaults};if(r.params&&typeof r.params==`object`)for(let[e,t]of Object.entries(r.params))e in i.defaults&&(typeof t==`string`?t.length<=2e3:typeof t==`number`?Number.isFinite(t):typeof t==`boolean`)&&(a[e]=t);for(let e of i.fields(a)){if(!(`id`in e)||!(e.id in a))continue;let t=a[e.id],r=r=>Error(`step ${n+1} (${i.label}): ${e.label} cannot be ${JSON.stringify(t)}; ${r}`);if(e.k===`select`&&!e.options.some(([e])=>e===String(t)))throw r(`choose ${e.options.map(([e])=>e).join(`, `)}`);if((e.k===`number`||e.k===`range`)&&(typeof t!=`number`||e.min!==void 0&&t<e.min||e.max!==void 0&&t>e.max))throw r(`it is a number${e.min===void 0?``:` from ${e.min}`}${e.max===void 0?``:` to ${e.max}`}`);if(e.k===`color`&&!/^#[0-9a-f]{6}$/i.test(String(t)))throw r(`it is a colour like #E5484D`);if(e.k===`check`&&typeof t!=`boolean`)throw r(`it is true or false`)}return{step:i.id,params:a}});return{id:`file`,name:typeof r.name==`string`&&r.name.trim()?r.name.slice(0,120):`Workflow`,steps:i}}function i(e){let n=t(e.name);return`# PDFBrick workflow "${e.name.replace(/[`"$]/g,``)}", exported ${new Date().toISOString().slice(0,10)}.
# Runs it on every PDF in a folder. Keep ${n} beside this script.
#   .\\${n.replace(/\.flow\.json$/,`.ps1`)} -In C:\\Scans -Out C:\\Scans\\Done
param([string]$In = '.', [string]$Out = '')
if (-not $Out) { $Out = Join-Path $In 'Done' }
$Out = $Out.TrimEnd('\\')
$exe = Join-Path $env:LOCALAPPDATA 'PDFBrick\\pdfbrick.exe'
if (-not (Test-Path $exe)) { $exe = 'pdfbrick' }
$flow = Join-Path $PSScriptRoot '${n.replace(/'/g,`''`)}'
New-Item -ItemType Directory -Force -Path $Out | Out-Null
$failed = 0
foreach ($f in Get-ChildItem -Path $In -Filter *.pdf -File) {
  # -o ends with \\ to name a folder; written \\\\ before the closing quote, or Windows reads \\" as a quote in the path
  $p = Start-Process -FilePath $exe -ArgumentList @('flow', "\`"$flow\`"", "\`"$($f.FullName)\`"", '-o', "\`"$Out\\\\\`"") -Wait -PassThru -NoNewWindow
  if ($p.ExitCode -ne 0) { $failed++; Write-Warning "$($f.Name): PDFBrick ended with $($p.ExitCode)" }
}
if ($failed) { exit 1 }
`}export{t as flowFileName,r as flowFromFile,i as flowScript,n as flowToFile};
//# sourceMappingURL=flowfile-Bcq1UHjX.js.map