var e=/\b(?:fine|all good|all ok|ok|okay|healthy|normal|no problems?|nothing wrong|looks good)\b/i;function t(t,n,r){return{kind:`say`,text:[t.filter(t=>!e.test(t)).map(e=>e.replace(/\bNaN\b/g,`not measured yet`)).join(`
`),n].filter(Boolean).join(`

`),measured:!0,lead:`Still checking: some figures are not measured yet.`,...r?{offer:r}:{}}}export{t as notFine};