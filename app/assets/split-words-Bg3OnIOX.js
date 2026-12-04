function e(e){return e.replace(/￾(?:\r?\n)?/g,``).replace(/(\p{L})-\r?\n(?=\p{Ll})/gu,`$1`)}function t(e){let t=``,n=[];for(let r=0;r<e.length;r++){let i=e[r];i===`￾`?(e[r+1]===`\r`&&r++,e[r+1]===`
`&&r++):(i!==`\r`||e[r+1]!==`
`)&&(t+=i,n.push(r))}return{text:t,at:n}}export{t as n,e as t};
//# sourceMappingURL=split-words-Bg3OnIOX.js.map