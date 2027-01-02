import{$ as e,At as t,C as n,Lt as r,Mt as i,Ot as a,Pt as o,Q as s,d as c,et as l,f as u,nt as d,p as f,tt as p,zt as m}from"./index-DWHiEf4_.js";import{i as h,l as g,n as _,o as v,r as y,s as b,u as x}from"./grade-i_Ccs8yO.js";import{t as S}from"./play-DDguxD_x.js";import{n as C}from"./title-D7CMpBYe.js";var w=m(r(),1),T=o(),E=[{name:`Hello, input`,stdin:`Ferris`,code:`use std::io;

fn main() {
    println!("What's your name?");
    let mut name = String::new();
    io::stdin().read_line(&mut name).expect("failed to read a line");
    println!("Hello, {}!", name.trim());
}
`},{name:`Structs, traits and iterators`,code:`use std::fmt;

#[derive(Debug, Clone, PartialEq)]
struct Player {
    name: String,
    score: u32,
}

impl fmt::Display for Player {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "{:<8}{:>5}", self.name, self.score)
    }
}

fn main() {
    let mut players = vec![
        Player { name: "ferris".into(), score: 1200 },
        Player { name: "corro".into(), score: 950 },
        Player { name: "bob".into(), score: 1310 },
    ];
    players.sort_by(|a, b| b.score.cmp(&a.score));
    for (rank, p) in players.iter().enumerate() {
        println!("#{} {p}", rank + 1);
    }
    let total: u32 = players.iter().map(|p| p.score).sum();
    println!("total: {total}");
}
`},{name:`Error handling with ?`,stdin:`12
7
not a number
`,code:`use std::io::{self, BufRead};
use std::num::ParseIntError;

fn parse_line(line: &str) -> Result<i64, ParseIntError> {
    let n: i64 = line.trim().parse()?;
    Ok(n * 2)
}

fn main() {
    for line in io::stdin().lock().lines() {
        let line = line.expect("read error");
        match parse_line(&line) {
            Ok(v) => println!("{line} doubled is {v}"),
            Err(e) => println!("skipping {line:?}: {e}"),
        }
    }
}
`},{name:`JSON with serde`,code:`use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize)]
struct Order {
    id: u32,
    item: String,
    quantity: u32,
}

fn main() -> Result<(), serde_json::Error> {
    let json = r#"{ "id": 7, "item": "crab plushie", "quantity": 2 }"#;
    let mut order: Order = serde_json::from_str(json)?;
    order.quantity += 1;
    println!("{order:?}");
    println!("{}", serde_json::to_string_pretty(&order)?);
    Ok(())
}
`},{name:`Async with Tokio`,code:`use tokio::time::{sleep, Duration};

async fn fetch(id: u32) -> String {
    sleep(Duration::from_millis(10 * id as u64)).await;
    format!("response {id}")
}

#[tokio::main]
async fn main() {
    // Both requests run at the same time; join! waits for both.
    let (a, b) = tokio::join!(fetch(2), fetch(1));
    println!("{a}, {b}");
}
`},{name:`Threads`,code:`use std::thread;

fn main() {
    let data: Vec<u64> = (1..=1_000).collect();
    // Scoped threads can borrow data from the stack safely.
    let total: u64 = thread::scope(|s| {
        let handles: Vec<_> = data
            .chunks(250)
            .map(|chunk| s.spawn(move || chunk.iter().sum::<u64>()))
            .collect();
        handles.into_iter().map(|h| h.join().unwrap()).sum()
    });
    println!("sum = {total}");
}
`},{name:`Command-line arguments`,args:`--shout hello world`,code:`use std::env;
use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.is_empty() {
        eprintln!("usage: echo [--shout] words...");
        return ExitCode::from(2);
    }
    let shout = args.iter().any(|a| a == "--shout");
    let words: Vec<&str> = args.iter().filter(|a| !a.starts_with("--")).map(|s| s.as_str()).collect();
    let line = words.join(" ");
    println!("{}", if shout { line.to_uppercase() } else { line });
    ExitCode::SUCCESS
}
`}],D=`rustarena-playground`;function O(){let e={code:E[0].code,stdin:E[0].stdin??``,args:``};try{let t=JSON.parse(localStorage.getItem(D)??`null`);return t&&typeof t.code==`string`?{...e,...t}:e}catch{return e}}function k(e){try{localStorage.setItem(D,JSON.stringify(e))}catch{}}function A(e){let t=[];for(let n of e.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g))t.push(n[1]??n[2]??n[3]);return t}var j=e=>`${location.origin}/playground/#code=${e}`,M=`That share link is damaged, so the program couldn't be loaded.`,N=()=>`This program came from a link. `+(l(d())?`It will run on this computer, and RustArena can't control what it does. The local runner has no sandbox.`:`It will run on ${p()}, the server you chose in Settings, and RustArena can't control what it does there.`)+` Run it only if you've read it and trust it.

Run it now?`;function P(){C(`Rust Playground: write and run Rust online`);let[r,o]=(0,w.useState)(O),[l,d]=(0,w.useState)(!1),[m,D]=(0,w.useState)(null),[P,F]=(0,w.useState)(``),[I,L]=(0,w.useState)(null),[R,z]=(0,w.useState)(``),[B,V]=(0,w.useState)(``),H=(0,w.useRef)(!1),U=(0,w.useRef)(null),W=e=>o(t=>{let n={...t,...e};return n.shared||k(n),n}),G=e=>{r.shared&&location.hash&&history.replaceState(history.state,``,location.pathname+location.search),W({...e,shared:!1})};(0,w.useEffect)(()=>{let e=/^#code=(.+)$/.exec(location.hash);e&&f(e[1],c).then(t=>{let n=JSON.parse(t);if(typeof n?.code!=`string`)throw Error(`no program`);W({code:n.code,stdin:String(n.stdin??``),args:String(n.args??``),shared:!0,askFirst:!0}),z(j(e[1])),D(null),F(`Loaded the shared program. RustArena didn't write or check it.`)}).catch(()=>{V(M),F(M)})},[]);let K=(0,w.useCallback)(async()=>{if(!H.current){H.current=!0;try{if(!await a())return;if(r.askFirst&&e()){if(!confirm(N()))return;W({askFirst:!1})}d(!0),F(`Running your program.`);let t=await _(r.code,{stdin:r.stdin,args:A(r.args)});if(s(t))return F(``);D(t),F(t.internalError?`Your code couldn't be run.`:t.compiled?t.note?`The program stopped with a problem.`:`The program finished.`:`It didn't compile.`)}finally{H.current=!1,d(!1)}}},[r]),q=async()=>{V(``);let e;try{e=await u(JSON.stringify({code:r.code,stdin:r.stdin,args:r.args}),c)}catch{L(null),V(`This program is too big to share as a link.`),F(`This program is too big to share as a link.`);return}let t=j(e);L(t);try{if(navigator.share){await navigator.share({title:`My Rust program on RustArena`,url:t}),F(`Shared.`);return}}catch{}try{await navigator.clipboard.writeText(t),F(`Link copied. Anyone who opens it sees this program.`)}catch{F(`Copy the link below to share this program.`)}},J=(0,w.useRef)(K);J.current=K;let Y=(0,w.useCallback)(()=>J.current(),[]),X=m?.compiled?m.diagnostics.filter(e=>e.severity===`warning`):[],Z=m?.run?m.run.stdout:``,Q=m?.run?.stderr.trim()??``,$=`https://play.rust-lang.org/?version=stable&mode=debug&edition=2024&code=${encodeURIComponent(r.code)}`;return(0,T.jsxs)(`div`,{className:`playground`,children:[(0,T.jsxs)(`div`,{className:`page-head`,children:[(0,T.jsx)(`h1`,{children:`Playground`}),(0,T.jsxs)(`p`,{className:`muted`,children:[`Write any Rust program and run it, compiled by the real Rust compiler (stable, edition 2024) on `,p(),`. Popular crates like `,(0,T.jsx)(`code`,{children:`serde`}),`, `,(0,T.jsx)(`code`,{children:`serde_json`}),`, `,(0,T.jsx)(`code`,{children:`tokio`}),`,`,` `,(0,T.jsx)(`code`,{children:`anyhow`}),`, `,(0,T.jsx)(`code`,{children:`thiserror`}),`, `,(0,T.jsx)(`code`,{children:`regex`}),`, `,(0,T.jsx)(`code`,{children:`itertools`}),`, `,(0,T.jsx)(`code`,{children:`rayon`}),` and `,(0,T.jsx)(`code`,{children:`chrono`}),` are available. When you press `,(0,T.jsx)(`b`,{children:`Run`}),`, your code and its input are sent to `,p(),`, so leave out passwords, personal details and private code. Your program is saved in this browser; `,(0,T.jsx)(`b`,{children:`Share`}),` makes a link that carries it.`]})]}),(0,T.jsxs)(`div`,{className:`row pg-examples`,children:[(0,T.jsx)(`label`,{className:`lbl`,htmlFor:`pg-example`,children:`Start from an example`}),(0,T.jsxs)(`select`,{id:`pg-example`,className:`select`,value:``,onChange:e=>{let t=E[Number(e.target.value)];t&&(r.code===t.code||confirm(`Replace your program with the "${t.name}" example?`))&&(G({code:t.code,stdin:t.stdin??``,args:t.args??``,askFirst:!1}),D(null))},children:[(0,T.jsx)(`option`,{value:``,children:`Choose…`}),E.map((e,t)=>(0,T.jsx)(`option`,{value:t,children:e.name},e.name))]})]}),(0,T.jsxs)(`div`,{className:`workbench`,ref:U,children:[B&&(0,T.jsx)(`div`,{className:`banner banner-fail`,children:(0,T.jsxs)(`span`,{children:[(0,T.jsx)(x,{className:`icon`,"aria-hidden":`true`}),` `,B]})}),r.shared&&(0,T.jsxs)(`p`,{className:`shared-notice`,children:[(0,T.jsx)(t,{className:`icon`,"aria-hidden":`true`}),(0,T.jsxs)(`span`,{children:[`You opened a shared program. RustArena didn't write or check it, so read it before you run it, and don't type passwords or personal details into it. Your own saved program is kept until you edit this one. See`,` `,(0,T.jsx)(i,{to:`/terms`,children:`Terms and privacy`}),`. `,(0,T.jsx)(`a`,{href:n(R),children:`Report this program`}),`.`]})]}),(0,T.jsx)(b,{value:r.code,onChange:e=>G({code:e}),onRun:Y,diagnostics:m?.diagnostics,minHeight:`320px`,label:`Your Rust program`}),(0,T.jsx)(y,{container:U}),(0,T.jsxs)(`div`,{className:`pg-io`,children:[(0,T.jsxs)(`div`,{children:[(0,T.jsx)(`label`,{className:`lbl`,htmlFor:`pg-stdin`,children:`Input (what the program reads from stdin)`}),(0,T.jsx)(`textarea`,{id:`pg-stdin`,className:`stdin`,rows:3,value:r.stdin,onChange:e=>W({stdin:e.target.value}),spellCheck:!1})]}),(0,T.jsxs)(`div`,{children:[(0,T.jsx)(`label`,{className:`lbl`,htmlFor:`pg-args`,children:`Command-line arguments`}),(0,T.jsx)(`input`,{id:`pg-args`,className:`stdin`,value:r.args,onChange:e=>W({args:e.target.value}),spellCheck:!1,placeholder:`--verbose input.txt`})]})]}),(0,T.jsxs)(`div`,{className:`actions`,children:[(0,T.jsx)(`button`,{className:`btn btn-primary`,onClick:K,disabled:l,"aria-keyshortcuts":`Control+Enter Meta+Enter`,children:l?`Compiling and running…`:(0,T.jsxs)(T.Fragment,{children:[(0,T.jsx)(S,{className:`icon`,"aria-hidden":`true`}),` Run `,(0,T.jsx)(`kbd`,{"aria-hidden":`true`,children:`⌃↵`})]})}),(0,T.jsx)(`button`,{className:`btn`,onClick:q,children:`Share`}),(0,T.jsxs)(`a`,{className:`btn btn-ghost`,href:$,target:`_blank`,rel:`noopener noreferrer`,children:[`Open in play.rust-lang.org `,(0,T.jsx)(g,{className:`icon`,"aria-hidden":`true`}),(0,T.jsx)(`span`,{className:`visually-hidden`,children:` (opens in a new tab)`})]})]}),I&&(0,T.jsxs)(`p`,{className:`small`,children:[(0,T.jsx)(`label`,{className:`lbl`,htmlFor:`pg-link`,children:`Share link`}),(0,T.jsx)(`input`,{id:`pg-link`,className:`share-link`,readOnly:!0,value:I,onFocus:e=>e.currentTarget.select()})]}),(0,T.jsx)(`p`,{className:`visually-hidden`,role:`status`,"aria-live":`polite`,children:P}),m&&(0,T.jsx)(`section`,{className:`results`,"aria-label":`Result`,children:m.internalError?(0,T.jsx)(v,{message:m.internalError}):m.compiled?(0,T.jsxs)(T.Fragment,{children:[(0,T.jsx)(`h2`,{className:`h3`,children:`Output`}),(0,T.jsx)(`pre`,{tabIndex:0,className:`console`,children:Z||`(no output)`}),Q&&(0,T.jsxs)(T.Fragment,{children:[(0,T.jsx)(`h2`,{className:`h3`,children:`Standard error`}),(0,T.jsx)(`pre`,{tabIndex:0,className:`console console-err`,children:Q})]}),m.run?.exitCode!=null&&m.run.exitCode!==0&&!m.note&&(0,T.jsxs)(`div`,{className:`t-note`,children:[`Exit code `,m.run.exitCode,`.`]}),m.run?.truncated&&(0,T.jsx)(`div`,{className:`t-note`,children:`Output was cut off after 64 KB.`}),m.note&&(0,T.jsx)(`div`,{className:`t-note`,children:m.note}),X.length>0&&(0,T.jsxs)(T.Fragment,{children:[(0,T.jsx)(`h2`,{className:`h3`,children:`Warnings`}),(0,T.jsx)(h,{diagnostics:X,raw:``})]})]}):(0,T.jsxs)(T.Fragment,{children:[(0,T.jsx)(`div`,{className:`banner banner-fail`,children:(0,T.jsxs)(`span`,{children:[(0,T.jsx)(x,{className:`icon`,"aria-hidden":`true`}),` It didn't compile`]})}),(0,T.jsx)(h,{diagnostics:m.diagnostics,raw:m.rawDiagnostics})]})})]})]})}export{P as default};