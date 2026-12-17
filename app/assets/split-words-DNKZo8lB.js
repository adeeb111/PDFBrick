var e=/(\p{L})-(?:\r\n|\r|\n)(?=\p{Ll})/u;function t(t){return t.replace(/￾(?:\r\n|\r|\n)?/g,``).replace(new RegExp(e.source,`gu`),`$1`)}function n(e,t=!1){let n=``,r=[];for(let i=0;i<e.length;i++){let a=e[i];if(a===`￾`)e[i+1]===`\r`&&i++,e[i+1]===`
`&&i++;else if(a!==`\r`||e[i+1]!==`
`){if(t&&a===`-`&&/\p{L}/u.test(e[i-1]??``)){let t=e[i+1]===`\r`&&e[i+2]===`
`?2:+(e[i+1]===`\r`||e[i+1]===`
`);if(t&&/\p{Ll}/u.test(e[i+1+t]??``)){i+=t;continue}}n+=a===`\r`?`
`:a,r.push(i)}}return{text:n,at:r}}var r=t=>t.includes(`￾`)||e.test(t);export{n as i,r as n,t as r,e as t};