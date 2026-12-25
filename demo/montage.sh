#!/usr/bin/env bash
# Montage de la vidéo démo (storyboard validé le 3 déc. 2026, demo/STORYBOARD.md) à partir des plans de demo/record.mjs.
# Aucune image n'est retouchée : chaque image filmée est affichée telle quelle, pendant sa durée de frames.json ; le
# montage ajoute seulement les cartons logo (début, fin), la bande des sous-titres en bas et les sous-titres incrustés.
# Pas de musique (piste audio muette, pour la compatibilité des réseaux sociaux).
#
# Usage : demo/montage.sh <vertical|horizontal> <dossier des prises> <liste des coupes> <sortie.mp4>
# Liste des coupes : une ligne par morceau, « <écran> <plan> [première image] [dernière image] », dans l'ordre du film ;
#  <écran> = numéro du storyboard (sous-titre affiché), <plan> = dossier relatif au dossier des prises, ou « carton-debut »
#  / « carton-fin ». Les lignes vides et celles qui commencent par # sont ignorées. Exemple : demo/coupes.txt.
set -euo pipefail
FORMAT=${1:?vertical ou horizontal}; TAKES=${2:?dossier des prises}; CUTS=${3:?liste des coupes}; OUT=${4:?sortie.mp4}
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/.." && pwd)
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT

node --input-type=module - "$FORMAT" "$TAKES" "$CUTS" "$WORK" "$ROOT" <<'NODE'
import {mkdirSync,readFileSync,symlinkSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';
const [format,takes,cuts,work,root]=process.argv.slice(2);
const V=format!=='horizontal';
const W=V?1080:1920,SCREEN_H=V?1740:960,H=V?1920:1080,FONT=V?46:40,MARGIN=V?62:34;
// Sous-titres validés (demo/STORYBOARD.md). L'écran 8 (brouillon) est retiré : le brouillon ne contient pas encore la
// mention d'information.
const CAPTIONS={
 2:'Chaque mois, des milliers d’entreprises bougent.',
 3:'Filtrez sur votre région.',
 4:'Créations et reprises, publiées au BODACC.',
 5:'Les reprises de votre zone, en un clic.',
 6:'Le signal, et sa source officielle datée.',
 7:'L’angle d’approche est proposé.',
 9:'La veille BODACC de votre zone.',
};
const CARD_SECONDS={'carton-debut':3.5,'carton-fin':3.5};

// Cartons : rendus par Chromium (police Inter), même fond que la bande des sous-titres (#f6f7f4).
const {chromium}=createRequire(join(root,'package.json'))('playwright');
const logo=readFileSync(join(root,'public/icons/icon-512.png')).toString('base64');
const card=(sub)=>`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;width:${W}px;height:${SCREEN_H}px;background:#f6f7f4;
 font-family:Inter,sans-serif;display:flex;align-items:center;justify-content:center}main{text-align:center;transform:translateY(${V?90:60}px)}
 img{width:${V?230:190}px;height:${V?230:190}px;border-radius:${V?54:44}px}h1{margin:${V?44:30}px 0 0;font-size:${V?92:80}px;letter-spacing:-.02em;color:#236c53;font-weight:700}
 p{margin:${V?26:18}px 0 0;font-size:${V?44:38}px;color:#236c53;font-weight:600}p span{background:#d8eb91;padding:6px 18px;border-radius:14px}</style>
 <main><img src="data:image/png;base64,${logo}"><h1>ProspectOS</h1>${sub?`<p><span>${sub}</span></p>`:''}</main>`;
const browser=await chromium.launch();const page=await browser.newPage({viewport:{width:W,height:SCREEN_H},deviceScaleFactor:1});
for(const [name,sub] of [['carton-debut',''],['carton-fin','prospectos.fr/veille-entreprises']]){
 await page.setContent(card(sub));await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:join(work,`${name}.jpg`),type:"jpeg",quality:95});
}
await browser.close();

// Une suite d'images à 30 i/s exactement : chaque image filmée est répétée le nombre d'images qui correspond à sa durée
// (arrondi sur le temps cumulé, sans dérive) ; les sous-titres suivent les écrans sur la même horloge.
const FPS=30;const seq=join(work,'seq');mkdirSync(seq);
const lines=readFileSync(cuts,'utf8').split('\n').map(l=>l.trim()).filter(l=>l&&!l.startsWith('#'));
let t=0,n=0;const spans=[];
const put=(file,d)=>{t+=d;const until=Math.round(t*FPS);for(;n<until;n++)symlinkSync(file,join(seq,`${String(n).padStart(6,'0')}.jpg`))};
for(const line of lines){
 const [screen,shot,from,to]=line.split(/\s+/);const start=t;
 if(shot in CARD_SECONDS){put(join(work,`${shot}.jpg`),CARD_SECONDS[shot]);spans.push({screen,start,end:t});continue}
 const dir=resolve(takes,shot);const meta=JSON.parse(readFileSync(join(dir,'frames.json'),'utf8'));
 if(meta.width!==W||meta.height!==SCREEN_H)throw Error(`${shot} : ${meta.width}×${meta.height}, attendu ${W}×${SCREEN_H}`);
 const a=from===undefined?0:Number(from),b=to===undefined?meta.frames.length-1:Number(to);
 for(const f of meta.frames.slice(a,b+1))put(join(dir,f.file),f.d);
 const prev=spans.at(-1);if(prev&&prev.screen===screen&&Math.abs(prev.end-start)<1e-6)prev.end=t;else spans.push({screen,start,end:t});
}
t=n/FPS;
const ts=s=>{const cs=Math.round(s*100);return `${Math.floor(cs/360000)}:${String(Math.floor(cs/6000)%60).padStart(2,'0')}:${String(Math.floor(cs/100)%60).padStart(2,'0')}.${String(cs%100).padStart(2,'0')}`};
let ass=`[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 0\n\n[V4+ Styles]\n`+
 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n'+
 `Style: Sous-titre,Inter SemiBold,${FONT},&H00536C23,&H00536C23,&H00F4F7F6,&H00F4F7F6,0,0,0,0,100,100,0,0,1,0,0,2,60,60,${MARGIN},1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;
for(const s of spans){const c=CAPTIONS[s.screen];if(c)ass+=`Dialogue: 0,${ts(s.start)},${ts(s.end)},Sous-titre,,0,0,0,,${c}\n`}
writeFileSync(join(work,'sous-titres.ass'),ass);
writeFileSync(join(work,'size'),`${W} ${H} ${t.toFixed(2)}\n`);
console.log(`montage : ${spans.length} morceaux, ${t.toFixed(1)} s`);
NODE

read -r W H DURATION < "$WORK/size"
ffmpeg -hide_banner -loglevel error -y -framerate 30 -i "$WORK/seq/%06d.jpg" -f lavfi -i anullsrc=r=48000:cl=stereo \
 -vf "pad=${W}:${H}:0:0:color=0xf6f7f4,subtitles=$WORK/sous-titres.ass,format=yuv420p" \
 -map 0:v -map 1:a -t "$DURATION" -c:v libx264 -preset slow -crf 17 -profile:v high -c:a aac -b:a 96k -movflags +faststart "$OUT"
echo "écrit : $OUT ($(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT") s)"
