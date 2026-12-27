import type { ReactNode } from 'react';
import { METER_LEVELS } from '../lib/meter';

const WALLS = ['#e9ecef', '#e7eef7', '#e3f0ea', '#fdf1dc', '#fde6cf', '#f9e1e8', '#efe3fb', '#ffe8c2'];
const COLORS = ['#ffd43b', '#ff8787', '#69db7c', '#74c0fc'];
const BULBS = [[44.5, 12.9], [83, 15.5], [121.5, 13.9], [160, 8], [198.5, 13.9], [237, 15.5], [275.5, 12.9]];

/** איור הדירה: כל רמה מוסיפה פריט. pop = הרמה שנפתחה עכשיו (מונפשת) */
export default function MeterScene({ level, pop }: { level: number; pop: number }) {
  const night = level >= METER_LEVELS.length;
  const g = (n: number, body: ReactNode) => level >= n && <g className={n === pop ? 'meter-pop' : undefined}>{body}</g>;
  return (
    <svg className="w-full h-auto block rounded-xl" viewBox="0 0 320 160" role="img"
      aria-label={`איור הדירה ברמה ${level}: ${METER_LEVELS[level - 1].name}`}>
    <rect width="320" height="122" fill={WALLS[level - 1]}/>
    <rect y="120" width="320" height="40" fill="#cfb491"/><rect y="120" width="320" height="3" fill="#b89a74"/>
    {g(5, <><ellipse cx="160" cy="141" rx="80" ry="11" fill="#e64980" opacity=".5"/></>)}
    <rect x="130" y="22" width="60" height="48" rx="3" fill={night ? '#2b2f5c' : '#bfe3ff'} stroke="#fff" strokeWidth="4"/>
    {night ? <><circle cx="177" cy="33" r="5" fill="#fff3bf"/><circle cx="141" cy="31" r="1.6" fill="#ffd43b"/><circle cx="150" cy="58" r="1.4" fill="#ffd43b"/><circle cx="172" cy="60" r="1.6" fill="#ffd43b"/></> : <circle cx="177" cy="34" r="6" fill="#ffd43b"/>}
    <path d="M160 22v48M130 46h60" stroke="#fff" strokeWidth="3"/>
    {g(7, <><path d="M6 6Q83 24 160 8Q237 24 314 6" stroke="#868e96" strokeWidth="1.5" fill="none"/>{BULBS.map(([x, y], i) => (
        <circle key={x} className="meter-bulb" cx={x} cy={y + 3.5} r="3.2" fill={COLORS[i % 4]} style={{ animationDelay: `${i * 0.3}s` }} />))}</>)}
    {g(5, <><rect x="232" y="30" width="44" height="34" rx="2" fill="#fff" stroke="#862e9c" strokeWidth="3"/><path d="M236 60l12-14 9 9 6-6 10 11z" fill="#74c0fc"/><circle cx="266" cy="40" r="4" fill="#fab005"/></>)}
    {g(3, <><circle cx="296" cy="54" r="26" fill="#ffe066" opacity=".35"/><path d="M296 60v58M284 120h24" stroke="#495057" strokeWidth="3" strokeLinecap="round"/><path d="M282 60l6-20h16l6 20z" fill="#ffd43b"/></>)}
    {g(2, <><path d="M14 120l4-22h20l4 22z" fill="#c0703a"/><ellipse cx="22" cy="86" rx="7" ry="14" fill="#2f9e44" transform="rotate(-25 22 86)"/><ellipse cx="34" cy="85" rx="7" ry="15" fill="#37b24d" transform="rotate(20 34 85)"/><ellipse cx="28" cy="80" rx="6" ry="16" fill="#40c057"/></>)}
    {g(6, <><rect x="46" y="104" width="44" height="16" rx="2" fill="#8d6e63"/><path d="M68 100v4" stroke="#212529" strokeWidth="3"/><rect x="47" y="72" width="42" height="28" rx="3" fill="#212529"/><rect x="50" y="75" width="36" height="22" fill="#4dabf7"/></>)}
    {g(4, <><rect x="104" y="84" width="112" height="22" rx="8" fill="#4c6ef5"/><rect x="98" y="96" width="124" height="20" rx="6" fill="#3b5bdb"/><rect x="94" y="92" width="14" height="26" rx="6" fill="#364fc7"/><rect x="212" y="92" width="14" height="26" rx="6" fill="#364fc7"/><path d="M104 118v4M216 118v4" stroke="#212529" strokeWidth="3"/></>)}
    {g(8, <><ellipse cx="190" cy="138" rx="16" ry="8" fill="#495057"/><circle cx="174" cy="131" r="7" fill="#495057"/><path d="M168 127l1-9 5 5zM176 124l5-6v9z" fill="#495057"/><path d="M205 139q11-2 8-13" stroke="#495057" strokeWidth="3" fill="none" strokeLinecap="round"/></>)}
    </svg>
  );
}
