import{t as e}from"./types-BDGFoXSp.js";const t=e=>new URL(
/* @vite-ignore */
e,import.meta.url),n=e=>t(e);async function r(r){let i=t(r);if(i.protocol===`file:`){let e=await(await import(
/* @vite-ignore */
`node:fs/promises`)).readFile(n(r));return new Uint8Array(e.buffer,e.byteOffset,e.length)}let a=await fetch(i.href);if(!a.ok)throw new e(`failed`,`A part of the kit could not be loaded.`);return new Uint8Array(await a.arrayBuffer())}export{t as n,r as t};