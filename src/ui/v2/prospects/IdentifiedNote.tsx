'use client';
// Once the company is identified, its form leaves the screen: this sentence says so and takes the focus the form had, instead
// of letting it fall to the top of the page. Nothing is shown to someone who was never asked.
import {useEffect,useRef,useState} from 'react';

export function IdentifiedNote({asking,text}:{asking:boolean;text:string}){
 const asked=useRef(false),said=useRef<HTMLParagraphElement>(null);const [done,setDone]=useState(false);
 useEffect(()=>{if(asking){asked.current=true;setDone(false)}else if(asked.current){asked.current=false;setDone(true)}},[asking]);
 useEffect(()=>{if(done)said.current?.focus()},[done]);
 return done?<p ref={said} tabIndex={-1} role="status" className="pos-pwhy__identified" data-testid="record-identified">{text}</p>:null;
}
