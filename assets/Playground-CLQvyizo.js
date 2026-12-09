import{St as e,U as t,d as n,f as r,wt as i,yt as a}from"./index-Dizik28J.js";import{i as o,l as s,n as c,o as l,r as u,s as d}from"./grade-CqhqyrXv.js";import{t as f}from"./external-link-BQIBJddD.js";import{t as p}from"./play-28gquGGi.js";import{n as m}from"./title-DPwxj39W.js";var h=i(e(),1),g=a(),_=[{name:`Hello, input`,stdin:`Ferris`,code:`use std::io;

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
`}],v=`rustarena-playground`;function y(){let e={code:_[0].code,stdin:_[0].stdin??``,args:``};try{let t=JSON.parse(localStorage.getItem(v)??`null`);return t&&typeof t.code==`string`?{...e,...t}:e}catch{return e}}function b(e){try{localStorage.setItem(v,JSON.stringify(e))}catch{}}function x(e){let t=[];for(let n of e.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g))t.push(n[1]??n[2]??n[3]);return t}function S(){m(`Rust Playground: write and run Rust online`);let[e,i]=(0,h.useState)(y),[a,v]=(0,h.useState)(!1),[S,C]=(0,h.useState)(null),[w,T]=(0,h.useState)(``),[E,D]=(0,h.useState)(null),O=(0,h.useRef)(!1),k=(0,h.useRef)(null),A=e=>i(t=>{let n={...t,...e};return b(n),n});(0,h.useEffect)(()=>{let e=/^#code=(.+)$/.exec(location.hash);e&&r(e[1]).then(e=>{let t=JSON.parse(e);A({code:String(t.code??``),stdin:String(t.stdin??``),args:String(t.args??``)}),C(null),T(`Loaded the shared program.`)}).catch(()=>T(`That share link is damaged, so the program couldn't be loaded.`))},[]);let j=(0,h.useCallback)(async()=>{if(!O.current){O.current=!0,v(!0),T(`Running your program.`);try{let t=await c(e.code,{stdin:e.stdin,args:x(e.args)});C(t),T(t.internalError?`Your code couldn't be run.`:t.compiled?t.note?`The program stopped with a problem.`:`The program finished.`:`It didn't compile.`)}finally{O.current=!1,v(!1)}}},[e]),M=async()=>{let t=`${location.origin}/playground/#code=${await n(JSON.stringify({code:e.code,stdin:e.stdin,args:e.args}))}`;D(t);try{if(navigator.share){await navigator.share({title:`My Rust program on RustArena`,url:t}),T(`Shared.`);return}}catch{}try{await navigator.clipboard.writeText(t),T(`Link copied. Anyone who opens it sees this program.`)}catch{T(`Copy the link below to share this program.`)}},N=(0,h.useRef)(j);N.current=j;let P=(0,h.useCallback)(()=>N.current(),[]),F=S?.compiled?S.diagnostics.filter(e=>e.severity===`warning`):[],I=S?.run?S.run.stdout:``,L=S?.run?.stderr.trim()??``,R=`https://play.rust-lang.org/?version=stable&mode=debug&edition=2024&code=${encodeURIComponent(e.code)}`;return(0,g.jsxs)(`div`,{className:`playground`,children:[(0,g.jsxs)(`div`,{className:`page-head`,children:[(0,g.jsx)(`h1`,{children:`Playground`}),(0,g.jsxs)(`p`,{className:`muted`,children:[`Write any Rust program and run it, compiled by the real Rust compiler (stable, edition 2024) on `,t(),`. Popular crates like `,(0,g.jsx)(`code`,{children:`serde`}),`, `,(0,g.jsx)(`code`,{children:`serde_json`}),`, `,(0,g.jsx)(`code`,{children:`tokio`}),`,`,` `,(0,g.jsx)(`code`,{children:`anyhow`}),`, `,(0,g.jsx)(`code`,{children:`thiserror`}),`, `,(0,g.jsx)(`code`,{children:`regex`}),`, `,(0,g.jsx)(`code`,{children:`itertools`}),`, `,(0,g.jsx)(`code`,{children:`rayon`}),` and `,(0,g.jsx)(`code`,{children:`chrono`}),` are available. Your code stays in this browser; `,(0,g.jsx)(`b`,{children:`Share`}),` `,`makes a link that carries it.`]})]}),(0,g.jsxs)(`div`,{className:`row pg-examples`,children:[(0,g.jsx)(`label`,{className:`lbl`,htmlFor:`pg-example`,children:`Start from an example`}),(0,g.jsxs)(`select`,{id:`pg-example`,className:`select`,value:``,onChange:t=>{let n=_[Number(t.target.value)];n&&(e.code===n.code||confirm(`Replace your program with the "${n.name}" example?`))&&(A({code:n.code,stdin:n.stdin??``,args:n.args??``}),C(null))},children:[(0,g.jsx)(`option`,{value:``,children:`Choose…`}),_.map((e,t)=>(0,g.jsx)(`option`,{value:t,children:e.name},e.name))]})]}),(0,g.jsxs)(`div`,{className:`workbench`,ref:k,children:[(0,g.jsx)(d,{value:e.code,onChange:e=>A({code:e}),onRun:P,diagnostics:S?.diagnostics,minHeight:`320px`,label:`Your Rust program`}),(0,g.jsx)(u,{container:k}),(0,g.jsxs)(`div`,{className:`pg-io`,children:[(0,g.jsxs)(`div`,{children:[(0,g.jsx)(`label`,{className:`lbl`,htmlFor:`pg-stdin`,children:`Input (what the program reads from stdin)`}),(0,g.jsx)(`textarea`,{id:`pg-stdin`,className:`stdin`,rows:3,value:e.stdin,onChange:e=>A({stdin:e.target.value}),spellCheck:!1})]}),(0,g.jsxs)(`div`,{children:[(0,g.jsx)(`label`,{className:`lbl`,htmlFor:`pg-args`,children:`Command-line arguments`}),(0,g.jsx)(`input`,{id:`pg-args`,className:`stdin`,value:e.args,onChange:e=>A({args:e.target.value}),spellCheck:!1,placeholder:`--verbose input.txt`})]})]}),(0,g.jsxs)(`div`,{className:`actions`,children:[(0,g.jsx)(`button`,{className:`btn btn-primary`,onClick:j,disabled:a,"aria-keyshortcuts":`Control+Enter Meta+Enter`,children:a?`Compiling and running…`:(0,g.jsxs)(g.Fragment,{children:[(0,g.jsx)(p,{className:`icon`,"aria-hidden":`true`}),` Run `,(0,g.jsx)(`kbd`,{"aria-hidden":`true`,children:`⌃↵`})]})}),(0,g.jsx)(`button`,{className:`btn`,onClick:M,children:`Share`}),(0,g.jsxs)(`a`,{className:`btn btn-ghost`,href:R,target:`_blank`,rel:`noopener noreferrer`,children:[`Open in play.rust-lang.org `,(0,g.jsx)(f,{className:`icon`,"aria-hidden":`true`}),(0,g.jsx)(`span`,{className:`visually-hidden`,children:` (opens in a new tab)`})]})]}),E&&(0,g.jsxs)(`p`,{className:`small`,children:[(0,g.jsx)(`label`,{className:`lbl`,htmlFor:`pg-link`,children:`Share link`}),(0,g.jsx)(`input`,{id:`pg-link`,className:`share-link`,readOnly:!0,value:E,onFocus:e=>e.currentTarget.select()})]}),(0,g.jsx)(`p`,{className:`visually-hidden`,role:`status`,"aria-live":`polite`,children:w}),S&&(0,g.jsx)(`section`,{className:`results`,"aria-label":`Result`,children:S.internalError?(0,g.jsx)(l,{message:S.internalError}):S.compiled?(0,g.jsxs)(g.Fragment,{children:[(0,g.jsx)(`h2`,{className:`h3`,children:`Output`}),(0,g.jsx)(`pre`,{tabIndex:0,className:`console`,children:I||`(no output)`}),L&&(0,g.jsxs)(g.Fragment,{children:[(0,g.jsx)(`h2`,{className:`h3`,children:`Standard error`}),(0,g.jsx)(`pre`,{tabIndex:0,className:`console console-err`,children:L})]}),S.run?.exitCode!=null&&S.run.exitCode!==0&&!S.note&&(0,g.jsxs)(`div`,{className:`t-note`,children:[`Exit code `,S.run.exitCode,`.`]}),S.run?.truncated&&(0,g.jsx)(`div`,{className:`t-note`,children:`Output was cut off after 64 KB.`}),S.note&&(0,g.jsx)(`div`,{className:`t-note`,children:S.note}),F.length>0&&(0,g.jsxs)(g.Fragment,{children:[(0,g.jsx)(`h2`,{className:`h3`,children:`Warnings`}),(0,g.jsx)(o,{diagnostics:F,raw:``})]})]}):(0,g.jsxs)(g.Fragment,{children:[(0,g.jsx)(`div`,{className:`banner banner-fail`,children:(0,g.jsxs)(`span`,{children:[(0,g.jsx)(s,{className:`icon`,"aria-hidden":`true`}),` It didn't compile`]})}),(0,g.jsx)(o,{diagnostics:S.diagnostics,raw:S.rawDiagnostics})]})})]})]})}export{S as default};