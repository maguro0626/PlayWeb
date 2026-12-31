/* モンスターライズ rpg_main.js — rpg.html から切り出し(push上限対策)。 */
const TC_DATA={normal:{bg:'#7a7a60',t:'#fff'},fairy:{bg:'#d878a0',t:'#fff'},dragon:{bg:'#6a28e8',t:'#fff'},ghost:{bg:'#5a4078',t:'#fff'},fire:{bg:'#d06010',t:'#fff'},water:{bg:'#3870d8',t:'#fff'},electric:{bg:'#b89000',t:'#111'},grass:{bg:'#48a030',t:'#fff'},poison:{bg:'#882888',t:'#fff'}};
function tcol(tp){return TC_DATA[tp]||{bg:'#666',t:'#fff'}}
/* タイプ相性表（完全版）: 登場する9タイプ全ての組み合わせを定義する。
   値は従来作のバランスを継承し、未定義だった組み合わせを補完した。 */
const TYPE_CHART={
normal:{normal:1,fairy:1,dragon:1,ghost:0,fire:1,water:1,electric:1,grass:1,poison:1},
fairy:{normal:1,fairy:1,dragon:2,ghost:2,fire:.5,water:1,electric:1,grass:1,poison:.5},
dragon:{normal:1,fairy:0,dragon:2,ghost:1,fire:1,water:1,electric:1,grass:1,poison:1},
ghost:{normal:0,fairy:1,dragon:1,ghost:2,fire:1,water:1,electric:1,grass:1,poison:1},
fire:{normal:1,fairy:1,dragon:.5,ghost:1,fire:.5,water:.5,electric:1,grass:2,poison:1},
water:{normal:1,fairy:1,dragon:.5,ghost:1,fire:2,water:.5,electric:1,grass:.5,poison:1},
electric:{normal:1,fairy:1,dragon:.5,ghost:1,fire:1,water:2,electric:.5,grass:.5,poison:1},
grass:{normal:1,fairy:1,dragon:.5,ghost:1,fire:.5,water:2,electric:1,grass:.5,poison:.5},
poison:{normal:1,fairy:2,dragon:1,ghost:.5,fire:1,water:1,electric:1,grass:2,poison:.5},
};
function typeEff(a,d){return(TYPE_CHART[a]&&TYPE_CHART[a][d]!=null)?TYPE_CHART[a][d]:1}
const M={
egg:{name:'たまご',desc:'小さな命',type:'normal',bg:'linear-gradient(135deg,#FFFAF0,#F5EDD5)',anim:'anim-pulse',base:{hp:20,atk:10,def:10,spd:10},moves:['tackle'],draw:()=>`<defs><radialGradient id="g0" cx="38%" cy="30%"><stop offset="0%" stop-color="#FFF"/><stop offset="70%" stop-color="#FFF5E8"/><stop offset="100%" stop-color="#EDE0C4"/></radialGradient></defs><ellipse cx="100" cy="110" rx="46" ry="56" fill="url(#g0)" stroke="#DDD0AA" stroke-width="1.5"/><circle cx="82" cy="88" r="5.5" fill="#CCAAE0" opacity=".55"/><circle cx="115" cy="98" r="4" fill="#CCAAE0" opacity=".5"/><ellipse cx="88" cy="90" rx="13" ry="8" fill="rgba(255,255,255,.5)" transform="rotate(-22,88,90)"/>`},
A:{name:'パフモ',desc:'まんまる ふわふわ',type:'fairy',bg:'linear-gradient(135deg,#FFF0F5,#FFE0EC)',anim:'anim-bounce',base:{hp:50,atk:35,def:40,spd:45},moves:['tackle','cuteWink','rollUp','starlight'],evolveAt:16,evolveTo:'AA',draw:()=>`<defs><radialGradient id="gA" cx="38%" cy="32%"><stop offset="0%" stop-color="#FFF"/><stop offset="65%" stop-color="#FFE5F0"/><stop offset="100%" stop-color="#FFC8DE"/></radialGradient></defs><ellipse cx="62" cy="118" rx="16" ry="10" fill="#FFD5EB" opacity=".7" transform="rotate(-30,62,118)"/><ellipse cx="138" cy="118" rx="16" ry="10" fill="#FFD5EB" opacity=".7" transform="rotate(30,138,118)"/><circle cx="100" cy="118" r="44" fill="url(#gA)" stroke="#FFB8D8" stroke-width="1"/><ellipse cx="100" cy="128" rx="26" ry="21" fill="rgba(255,255,255,.75)"/><circle cx="74" cy="84" r="13" fill="#FFD0E8" stroke="#FFB8D8" stroke-width="1"/><circle cx="126" cy="84" r="13" fill="#FFD0E8" stroke="#FFB8D8" stroke-width="1"/><circle cx="87" cy="111" r="10" fill="#1A0810"/><circle cx="113" cy="111" r="10" fill="#1A0810"/><circle cx="90" cy="108" r="3.5" fill="white"/><circle cx="116" cy="108" r="3.5" fill="white"/><circle cx="76" cy="119" r="9" fill="#FFB0CC" opacity=".45"/><circle cx="124" cy="119" r="9" fill="#FFB0CC" opacity=".45"/><path d="M93 123 Q100 129 107 123" stroke="#CC6688" stroke-width="2" fill="none" stroke-linecap="round"/>`},
B:{name:'イグニク',desc:'ちいさなドラゴン',type:'dragon',bg:'linear-gradient(135deg,#E8FFFC,#CCEFFF)',anim:'anim-wobble',base:{hp:45,atk:55,def:35,spd:52},moves:['scratch','dragonBreath','dragonDance','dragonClaw'],evolveAt:16,evolveTo:'BB',draw:()=>`<defs><linearGradient id="gB" x1="20%" y1="0%" x2="80%" y2="100%"><stop offset="0%" stop-color="#88EEDD"/><stop offset="100%" stop-color="#00AACC"/></linearGradient></defs><path d="M100 165 Q130 176 148 163 Q152 143 136 137" fill="#00AACC" opacity=".8"/><path d="M100 78 Q136 78 147 110 Q150 132 136 150 Q120 164 100 164 Q80 164 64 150 Q50 132 53 110 Q64 78 100 78Z" fill="url(#gB)" stroke="#009AB8" stroke-width="1.5"/><ellipse cx="100" cy="133" rx="28" ry="23" fill="rgba(200,255,245,.7)"/><polygon points="82,80 77,61 88,78" fill="#00CCEE"/><polygon points="100,77 100,55 108,76" fill="#00DDFF"/><polygon points="118,80 123,61 112,78" fill="#00CCEE"/><ellipse cx="86" cy="107" rx="10" ry="7" fill="#001820"/><ellipse cx="114" cy="107" rx="10" ry="7" fill="#001820"/><ellipse cx="89" cy="105" rx="4" ry="3" fill="white"/><ellipse cx="117" cy="105" rx="4" ry="3" fill="white"/><path d="M68 153 L60 160 M73 159 L66 165" stroke="#009AB8" stroke-width="2.5" stroke-linecap="round"/><path d="M132 153 L140 160 M127 159 L134 165" stroke="#009AB8" stroke-width="2.5" stroke-linecap="round"/>`},
C:{name:'ルメッシュ',desc:'ふわっと浮かんでる',type:'ghost',bg:'linear-gradient(135deg,#F2E8FF,#E0D0FF)',anim:'anim-float',base:{hp:40,atk:48,def:30,spd:58},moves:['haunt','ghostStrike','hypnosis','voidRay'],evolveAt:16,evolveTo:'CC',draw:()=>`<defs><radialGradient id="gC" cx="42%" cy="38%"><stop offset="0%" stop-color="#DDD0FF"/><stop offset="60%" stop-color="#A888EE"/><stop offset="100%" stop-color="#7755CC"/></radialGradient><filter id="gCf"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><path d="M78 150 Q64 172 55 182" stroke="#9977CC" stroke-width="9" fill="none" stroke-linecap="round" opacity=".55"/><path d="M100 158 Q98 176 94 188" stroke="#9977CC" stroke-width="9" fill="none" stroke-linecap="round" opacity=".48"/><path d="M122 150 Q136 172 145 182" stroke="#9977CC" stroke-width="9" fill="none" stroke-linecap="round" opacity=".55"/><path d="M100 68 Q132 66 144 90 Q158 118 150 144 Q140 165 120 164 Q104 172 86 162 Q62 152 56 130 Q48 106 62 86 Q73 66 100 68Z" fill="url(#gC)" opacity=".93"/><circle cx="87" cy="108" r="14" fill="#180A28"/><circle cx="114" cy="113" r="9" fill="#180A28"/><circle cx="91" cy="103" r="5" fill="rgba(220,180,255,.9)"/><circle cx="117" cy="109" r="3" fill="rgba(220,180,255,.9)"/><path d="M58 108 Q43 103 38 112 Q43 122 56 118" fill="#8866BB" opacity=".65"/><path d="M142 122 Q157 117 162 126 Q157 135 146 130" fill="#8866BB" opacity=".65"/>`},
AA:{name:'フラッフィア',desc:'天使型ふわふわ',type:'fairy',bg:'linear-gradient(135deg,#FFF5F8,#FFE5EE)',anim:'anim-bounce',base:{hp:80,atk:62,def:68,spd:72},moves:['cuteWink','rollUp','fairyDance','starlightEx'],evolveAt:32,evolveTo:'AAA',draw:()=>`<defs><radialGradient id="gAA" cx="36%" cy="30%"><stop offset="0%" stop-color="#FFF"/><stop offset="60%" stop-color="#FFE0EE"/><stop offset="100%" stop-color="#FFC0D8"/></radialGradient><filter id="gAAf"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><path d="M52 108 Q30 88 22 72 Q35 68 50 82 Q56 90 58 104Z" fill="rgba(255,230,245,.9)"/><path d="M148 108 Q170 88 178 72 Q165 68 150 82 Q144 90 142 104Z" fill="rgba(255,230,245,.9)"/><circle cx="100" cy="118" r="48" fill="url(#gAA)" stroke="#FFB0D0" stroke-width="1"/><ellipse cx="100" cy="128" rx="30" ry="26" fill="rgba(255,255,255,.8)"/><path d="M70 75 Q60 50 74 46 Q82 55 78 72Z" fill="#FFD0E8" stroke="#FFB8D8" stroke-width="1"/><path d="M130 75 Q140 50 126 46 Q118 55 122 72Z" fill="#FFD0E8" stroke="#FFB8D8" stroke-width="1"/><ellipse cx="100" cy="68" rx="22" ry="7" fill="none" stroke="#FFDD88" stroke-width="3" opacity=".8" filter="url(#gAAf)"/><circle cx="86" cy="110" r="12" fill="#180A10"/><circle cx="114" cy="110" r="12" fill="#180A10"/><circle cx="89" cy="106" r="4.5" fill="white"/><circle cx="117" cy="106" r="4.5" fill="white"/><path d="M92 124 Q100 131 108 124" stroke="#CC5577" stroke-width="2" fill="none" stroke-linecap="round"/><text x="64" y="86" font-size="10" fill="#FFDD88" opacity=".8">★</text><text x="128" y="86" font-size="10" fill="#FFDD88" opacity=".8">★</text>`},
BB:{name:'ブレイザー',desc:'もえるドラゴン',type:'fire',bg:'linear-gradient(135deg,#FFF2E0,#FFE0B0)',anim:'anim-dance',base:{hp:75,atk:88,def:55,spd:78},moves:['dragonBreath','dragonDance','flameBreath','dragonClaw'],evolveAt:32,evolveTo:'BBB',draw:()=>`<defs><linearGradient id="gBB" x1="20%" y1="0%" x2="80%" y2="100%"><stop offset="0%" stop-color="#FFCC66"/><stop offset="100%" stop-color="#FF5500"/></linearGradient><filter id="gBBf"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><path d="M52 108 Q28 80 20 55 Q38 55 58 78 Q62 92 60 108Z" fill="#FF9922" opacity=".85"/><path d="M148 108 Q172 80 180 55 Q162 55 142 78 Q138 92 140 108Z" fill="#FF9922" opacity=".85"/><path d="M100 162 Q130 178 148 168 Q152 148 135 142" fill="#FF6600"/><path d="M100 76 Q136 76 148 110 Q151 132 136 150 Q120 162 100 162 Q80 162 64 150 Q49 132 52 110 Q64 76 100 76Z" fill="url(#gBB)" stroke="#EE5500" stroke-width="1.5"/><ellipse cx="100" cy="132" rx="30" ry="23" fill="rgba(255,230,150,.6)"/><path d="M82,74 Q79,56 84,46 Q90,58 88,72Z" fill="#FF4400"/><path d="M100,70 Q100,48 106,38 Q112,52 108,70Z" fill="#FF6600"/><path d="M118,74 Q121,56 116,46 Q110,58 112,72Z" fill="#FF4400"/><ellipse cx="85" cy="106" rx="11" ry="8" fill="#220800"/><ellipse cx="115" cy="106" rx="11" ry="8" fill="#220800"/><ellipse cx="88" cy="104" rx="4.5" ry="3" fill="#FF8844"/><ellipse cx="118" cy="104" rx="4.5" ry="3" fill="#FF8844"/>`},
CC:{name:'ドレッドリング',desc:'くらやみから来た',type:'ghost',bg:'linear-gradient(135deg,#20103A,#12062A)',anim:'anim-float',base:{hp:65,atk:78,def:52,spd:88},moves:['ghostStrike','hypnosis','voidRay','shadowBurst'],evolveAt:32,evolveTo:'CCA',draw:()=>`<defs><radialGradient id="gCC" cx="44%" cy="38%"><stop offset="0%" stop-color="#4A2880"/><stop offset="55%" stop-color="#2A1055"/><stop offset="100%" stop-color="#100520"/></radialGradient><filter id="gCCf"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><ellipse cx="100" cy="110" rx="62" ry="70" fill="rgba(80,20,140,.15)" filter="url(#gCCf)"/><path d="M76 152 Q62 174 52 186" stroke="#4A2280" stroke-width="11" fill="none" stroke-linecap="round" opacity=".6"/><path d="M100 160 Q98 178 92 190" stroke="#4A2280" stroke-width="10" fill="none" stroke-linecap="round" opacity=".5"/><path d="M124 152 Q138 174 148 186" stroke="#4A2280" stroke-width="11" fill="none" stroke-linecap="round" opacity=".6"/><path d="M100 65 Q135 63 148 90 Q162 120 152 148 Q142 168 120 167 Q104 175 84 165 Q58 154 52 130 Q44 104 58 83 Q70 63 100 65Z" fill="url(#gCC)" opacity=".96"/><polygon points="84,67 80,48 90,65" fill="rgba(120,60,200,.6)"/><polygon points="100,63 100,43 108,62" fill="rgba(140,80,220,.65)"/><polygon points="116,67 120,48 110,65" fill="rgba(120,60,200,.6)"/><circle cx="88" cy="110" r="14" fill="#04000E"/><circle cx="88" cy="110" r="8" fill="#6622AA" opacity=".7" filter="url(#gCCf)"/><circle cx="88" cy="110" r="4" fill="#AA44EE" opacity=".8"/><circle cx="113" cy="113" r="10" fill="#04000E"/><circle cx="113" cy="113" r="5" fill="#6622AA" opacity=".65" filter="url(#gCCf)"/><circle cx="113" cy="113" r="2.5" fill="#AA44EE" opacity=".8"/>`},
AAA:{name:'セレスティア',desc:'光の女神',type:'fairy',bg:'linear-gradient(135deg,#FFFAF0,#FFF0B0)',anim:'anim-float',base:{hp:110,atk:90,def:95,spd:100},moves:['fairyDance','starlightEx','divinePulse','rollUp'],draw:()=>`<defs><radialGradient id="gAAA" cx="36%" cy="30%"><stop offset="0%" stop-color="#FFF"/><stop offset="60%" stop-color="#FFEEBB"/><stop offset="100%" stop-color="#FFCC44"/></radialGradient><filter id="gAAAf"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><path d="M44 108 Q20 82 14 58 Q34 60 52 82 Q56 96 54 112Z" fill="rgba(255,240,200,.9)"/><path d="M156 108 Q180 82 186 58 Q166 60 148 82 Q144 96 146 112Z" fill="rgba(255,240,200,.9)"/><path d="M44 125 Q20 116 16 100 Q36 99 50 116Z" fill="rgba(255,230,180,.75)"/><path d="M156 125 Q180 116 184 100 Q164 99 150 116Z" fill="rgba(255,230,180,.75)"/><circle cx="100" cy="118" r="50" fill="url(#gAAA)" stroke="#FFDD44" stroke-width="1.5"/><ellipse cx="100" cy="130" rx="34" ry="28" fill="rgba(255,255,255,.85)"/><path d="M66 66 Q52 38 68 30 Q80 44 74 64Z" fill="#FFE8B8" stroke="#FFCC44" stroke-width="1.2"/><path d="M134 66 Q148 38 132 30 Q120 44 126 64Z" fill="#FFE8B8" stroke="#FFCC44" stroke-width="1.2"/><text x="76" y="46" font-size="24" fill="#FFEE44" filter="url(#gAAAf)">★</text><ellipse cx="100" cy="60" rx="26" ry="9" fill="none" stroke="#FFDD88" stroke-width="3.5" opacity=".9" filter="url(#gAAAf)"/><circle cx="86" cy="110" r="13" fill="#180A10"/><circle cx="114" cy="110" r="13" fill="#180A10"/><circle cx="89" cy="106" r="5" fill="white"/><circle cx="117" cy="106" r="5" fill="white"/><path d="M90 126 Q100 134 110 126" stroke="#CC5533" stroke-width="2.5" fill="none" stroke-linecap="round"/>`},
BBB:{name:'インフェルノ',desc:'最強の炎竜',type:'fire',bg:'linear-gradient(135deg,#300800,#500A00)',anim:'anim-dance',base:{hp:100,atk:122,def:80,spd:112},moves:['dragonDance','dragonClaw','flameBreath','infernoBlast'],draw:()=>`<defs><linearGradient id="g3B" x1="20%" y1="0%" x2="80%" y2="100%"><stop offset="0%" stop-color="#FF8844"/><stop offset="50%" stop-color="#CC2200"/><stop offset="100%" stop-color="#880000"/></linearGradient><filter id="g3Bf"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><circle cx="100" cy="112" r="65" fill="rgba(255,50,0,.08)" filter="url(#g3Bf)"/><path d="M40 105 Q8 68 4 30 Q30 30 54 64 Q60 86 56 108Z" fill="#CC4400" opacity=".9"/><path d="M160 105 Q192 68 196 30 Q170 30 146 64 Q140 86 144 108Z" fill="#CC4400" opacity=".9"/><path d="M74,74 Q68,46 76,28 Q86,48 84,72Z" fill="#FF1100"/><path d="M100,66 Q100,36 108,18 Q116,40 112,66Z" fill="#FF4400"/><path d="M126,74 Q132,46 124,28 Q114,48 116,72Z" fill="#FF1100"/><path d="M100 72 Q140 72 152 110 Q155 134 140 154 Q124 170 100 170 Q76 170 60 154 Q45 134 48 110 Q60 72 100 72Z" fill="url(#g3B)" stroke="#660000" stroke-width="2"/><ellipse cx="84" cy="107" rx="12" ry="9" fill="#100000"/><ellipse cx="84" cy="107" rx="8" ry="6" fill="#FF2200" opacity=".7" filter="url(#g3Bf)"/><ellipse cx="84" cy="107" rx="4.5" ry="3.5" fill="#FF6622"/><ellipse cx="116" cy="107" rx="12" ry="9" fill="#100000"/><ellipse cx="116" cy="107" rx="8" ry="6" fill="#FF2200" opacity=".7" filter="url(#g3Bf)"/><ellipse cx="116" cy="107" rx="4.5" ry="3.5" fill="#FF6622"/>`},
CCA:{name:'スターブライト',desc:'流れ星の神',type:'ghost',bg:'linear-gradient(135deg,#080820,#101035)',anim:'anim-float',base:{hp:90,atk:108,def:70,spd:120},moves:['hypnosis','voidRay','shadowBurst','starExplosion'],draw:()=>`<defs><radialGradient id="gCA" cx="44%" cy="38%"><stop offset="0%" stop-color="#FFFEF0"/><stop offset="55%" stop-color="#EEE880"/><stop offset="100%" stop-color="#CCCC00"/></radialGradient><filter id="gCAf"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><ellipse cx="100" cy="110" rx="62" ry="70" fill="rgba(255,255,100,.1)" filter="url(#gCAf)"/><path d="M78 152 Q64 174 56 184" stroke="rgba(220,220,50,.55)" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M122 152 Q136 174 144 184" stroke="rgba(220,220,50,.55)" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M100 65 Q135 63 148 90 Q162 120 152 148 Q142 168 120 167 Q104 175 84 165 Q58 154 52 130 Q44 104 58 83 Q70 63 100 65Z" fill="url(#gCA)" opacity=".93"/><text x="85" y="58" font-size="28" fill="#FFEE44" filter="url(#gCAf)">★</text><circle cx="88" cy="110" r="13" fill="#180A00"/><circle cx="114" cy="113" r="10" fill="#180A00"/><circle cx="91" cy="106" r="5" fill="rgba(255,240,150,.95)"/><circle cx="117" cy="110" r="3.5" fill="rgba(255,240,150,.95)"/><circle cx="88" cy="110" r="4" fill="#FFEE44" opacity=".5" filter="url(#gCAf)"/>`},
GR1:{name:'クサリン',desc:'つるのようなからだ',type:'grass',bg:'linear-gradient(135deg,#E8FFE0,#C8F0B8)',anim:'anim-wobble',base:{hp:45,atk:50,def:40,spd:42},moves:['tackle','vineWhip','growl','spore'],evolveAt:16,evolveTo:'GR2',draw:()=>`<defs><radialGradient id="gGR1" cx="40%" cy="35%"><stop offset="0%" stop-color="#AAEEBB"/><stop offset="100%" stop-color="#44AA44"/></radialGradient></defs><ellipse cx="60" cy="125" rx="28" ry="22" fill="#55BB33"/><ellipse cx="140" cy="125" rx="28" ry="22" fill="#55BB33"/><circle cx="100" cy="115" r="42" fill="url(#gGR1)" stroke="#338822" stroke-width="1.5"/><ellipse cx="100" cy="128" rx="25" ry="18" fill="rgba(200,255,200,.6)"/><path d="M88 74 Q82 52 90 44 Q100 58 96 73Z" fill="#22AA11"/><path d="M112 74 Q118 52 110 44 Q100 58 104 73Z" fill="#33BB22"/><circle cx="88" cy="108" r="11" fill="#102810"/><circle cx="112" cy="108" r="11" fill="#102810"/><circle cx="91" cy="105" r="4" fill="rgba(255,255,255,.9)"/><circle cx="115" cy="105" r="4" fill="rgba(255,255,255,.9)"/><path d="M92 120 Q100 126 108 120" stroke="#115511" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="68" cy="150" r="6" fill="#FFCC00"/><circle cx="132" cy="150" r="6" fill="#FFCC00"/>`},
GR2:{name:'クサマント',desc:'つるのマント',type:'grass',bg:'linear-gradient(135deg,#D0F8C0,#A8EE88)',anim:'anim-float',base:{hp:75,atk:85,def:70,spd:65},moves:['vineWhip','leafBlade','spore','naturePower'],draw:()=>`<defs><radialGradient id="gGR2" cx="40%" cy="35%"><stop offset="0%" stop-color="#BBEEAA"/><stop offset="100%" stop-color="#338833"/></radialGradient></defs><path d="M44 110 Q22 85 20 65 Q40 70 54 92 Q56 102 52 112Z" fill="#33AA22" opacity=".8"/><path d="M156 110 Q178 85 180 65 Q160 70 146 92 Q144 102 148 112Z" fill="#33AA22" opacity=".8"/><circle cx="100" cy="112" r="50" fill="url(#gGR2)" stroke="#227722" stroke-width="1.5"/><ellipse cx="100" cy="125" rx="32" ry="25" fill="rgba(200,255,180,.7)"/><path d="M72 64 Q62 38 76 28 Q86 46 80 63Z" fill="#228822"/><path d="M100 60 Q100 32 110 22 Q118 42 112 60Z" fill="#33AA22"/><path d="M128 64 Q138 38 124 28 Q114 46 120 63Z" fill="#228822"/><circle cx="88" cy="108" r="12" fill="#081808"/><circle cx="112" cy="108" r="12" fill="#081808"/><circle cx="91" cy="104" r="4.5" fill="rgba(200,255,180,.9)"/><circle cx="115" cy="104" r="4.5" fill="rgba(200,255,180,.9)"/><path d="M90 122 Q100 130 110 122" stroke="#115511" stroke-width="2.5" fill="none" stroke-linecap="round"/>`},
WA1:{name:'ウォータン',desc:'みずがすきなたぬき',type:'water',bg:'linear-gradient(135deg,#E0F0FF,#C0E0FF)',anim:'anim-bounce',base:{hp:48,atk:45,def:55,spd:45},moves:['tackle','waterGun','bubble','aquaJet'],evolveAt:16,evolveTo:'WA2',draw:()=>`<defs><radialGradient id="gWA1" cx="38%" cy="32%"><stop offset="0%" stop-color="#CCF0FF"/><stop offset="100%" stop-color="#3388CC"/></radialGradient></defs><circle cx="100" cy="118" r="46" fill="url(#gWA1)" stroke="#2266AA" stroke-width="1.5"/><ellipse cx="100" cy="130" rx="30" ry="22" fill="rgba(255,255,255,.7)"/><ellipse cx="75" cy="92" rx="18" ry="15" fill="#55AAEE" opacity=".7"/><ellipse cx="125" cy="92" rx="18" ry="15" fill="#55AAEE" opacity=".7"/><path d="M80 155 Q100 165 120 155 Q115 175 100 178 Q85 175 80 155Z" fill="#88CCFF" opacity=".8"/><circle cx="88" cy="112" r="11" fill="#0a1828"/><circle cx="112" cy="112" r="11" fill="#0a1828"/><circle cx="91" cy="109" r="4" fill="white"/><circle cx="115" cy="109" r="4" fill="white"/><path d="M85 123 Q100 131 115 123" stroke="#115588" stroke-width="2" fill="none" stroke-linecap="round"/>`},
WA2:{name:'ウォーカイ',desc:'みずのよろい武者',type:'water',bg:'linear-gradient(135deg,#C0DDFF,#8ABCF0)',anim:'anim-wobble',base:{hp:80,atk:75,def:88,spd:70},moves:['waterGun','aquaJet','hydroPump','iceBeam'],draw:()=>`<defs><linearGradient id="gWA2" x1="20%" y1="0%" x2="80%" y2="100%"><stop offset="0%" stop-color="#88CCFF"/><stop offset="100%" stop-color="#1155AA"/></linearGradient></defs><path d="M54 110 Q30 80 26 52 Q50 60 64 88 Q66 100 62 112Z" fill="#1155AA" opacity=".8"/><path d="M146 110 Q170 80 174 52 Q150 60 136 88 Q134 100 138 112Z" fill="#1155AA" opacity=".8"/><path d="M100 70 Q140 70 152 106 Q155 130 140 150 Q124 166 100 166 Q76 166 60 150 Q45 130 48 106 Q60 70 100 70Z" fill="url(#gWA2)" stroke="#003388" stroke-width="2"/><ellipse cx="100" cy="130" rx="32" ry="25" fill="rgba(200,240,255,.6)"/><ellipse cx="100" cy="60" rx="18" ry="6" fill="#0055BB" opacity=".8"/><ellipse cx="85" cy="106" rx="12" ry="9" fill="#001833"/><ellipse cx="115" cy="106" rx="12" ry="9" fill="#001833"/><ellipse cx="88" cy="103" rx="5" ry="3.5" fill="rgba(180,230,255,.9)"/><ellipse cx="118" cy="103" rx="5" ry="3.5" fill="rgba(180,230,255,.9)"/>`},
EL1:{name:'デンリス',desc:'でんきをためてる',type:'electric',bg:'linear-gradient(135deg,#FFFFF0,#FFEEAA)',anim:'anim-bounce',base:{hp:40,atk:55,def:35,spd:80},moves:['tackle','thunderShock','growl','spark'],evolveAt:20,evolveTo:'EL2',draw:()=>`<defs><radialGradient id="gEL1" cx="38%" cy="32%"><stop offset="0%" stop-color="#FFFACC"/><stop offset="100%" stop-color="#FFCC00"/></radialGradient></defs><path d="M55 95 Q38 78 35 62 Q50 65 58 82Z" fill="#FFCC00"/><path d="M145 95 Q162 78 165 62 Q150 65 142 82Z" fill="#FFCC00"/><circle cx="100" cy="118" r="44" fill="url(#gEL1)" stroke="#CC9900" stroke-width="1.5"/><ellipse cx="100" cy="130" rx="28" ry="20" fill="rgba(255,255,200,.8)"/><path d="M155 80 Q178 68 176 52 Q162 52 152 68Z" fill="#FFDD00" stroke="#AA8800" stroke-width="1"/><circle cx="87" cy="110" r="12" fill="#201000"/><circle cx="113" cy="110" r="12" fill="#201000"/><circle cx="90" cy="107" r="4.5" fill="rgba(255,255,200,.9)"/><circle cx="116" cy="107" r="4.5" fill="rgba(255,255,200,.9)"/><circle cx="77" cy="120" r="10" fill="#FF4400" opacity=".5"/><circle cx="123" cy="120" r="10" fill="#FF4400" opacity=".5"/><polygon points="100,72 92,88 100,84 92,102" fill="#FFAA00" stroke="#CC6600" stroke-width="1"/>`},
EL2:{name:'デンライザー',desc:'いかずちのけしん',type:'electric',bg:'linear-gradient(135deg,#202000,#443300)',anim:'anim-dance',base:{hp:70,atk:92,def:60,spd:115},moves:['spark','thunderbolt','thunder','voltTackle'],draw:()=>`<defs><radialGradient id="gEL2" cx="38%" cy="32%"><stop offset="0%" stop-color="#FFEE44"/><stop offset="60%" stop-color="#FFAA00"/><stop offset="100%" stop-color="#CC5500"/></radialGradient><filter id="gEL2f"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><path d="M38 102 Q10 68 8 38 Q32 44 50 75 Q54 90 50 106Z" fill="#FFAA00" opacity=".85"/><path d="M162 102 Q190 68 192 38 Q168 44 150 75 Q146 90 150 106Z" fill="#FFAA00" opacity=".85"/><path d="M100 70 Q140 70 152 108 Q155 130 140 152 Q122 168 100 168 Q78 168 60 152 Q45 130 48 108 Q60 70 100 70Z" fill="url(#gEL2)" stroke="#884400" stroke-width="2"/><polygon points="100,50 88,72 100,66 88,90" fill="#FFFFFF" stroke="#FFEE00" stroke-width="1.5" filter="url(#gEL2f)"/><polygon points="100,50 112,72 100,66 112,90" fill="#FFFFFF" stroke="#FFEE00" stroke-width="1.5" filter="url(#gEL2f)"/><ellipse cx="84" cy="108" rx="12" ry="9" fill="#100800"/><ellipse cx="84" cy="108" rx="7" ry="5" fill="#FF8800" opacity=".7" filter="url(#gEL2f)"/><ellipse cx="84" cy="108" rx="3.5" ry="2.5" fill="#FFEE00"/><ellipse cx="116" cy="108" rx="12" ry="9" fill="#100800"/><ellipse cx="116" cy="108" rx="7" ry="5" fill="#FF8800" opacity=".7" filter="url(#gEL2f)"/><ellipse cx="116" cy="108" rx="3.5" ry="2.5" fill="#FFEE00"/>`},
};
const MV={
tackle:{name:'たいあたり',type:'normal',power:40,pp:35,acc:100,eff:null,desc:'体でぶつかる',emoji:'💥'},
growl:{name:'なきごえ',type:'normal',power:0,pp:40,acc:100,eff:'lowerAtk',desc:'こうげきを下げる',emoji:'📣'},
cuteWink:{name:'かわいいウインク',type:'normal',power:0,pp:20,acc:100,eff:'lowerAtk',desc:'こうげきを下げる',emoji:'😊'},
rollUp:{name:'まるまる',type:'normal',power:0,pp:15,acc:100,eff:'raiseDef',desc:'ぼうぎょを上げる',emoji:'🟡'},
scratch:{name:'ひっかく',type:'normal',power:40,pp:35,acc:100,eff:null,desc:'鋭い爪で攻撃',emoji:'🐾'},
starlight:{name:'ほしのひかり',type:'fairy',power:65,pp:15,acc:100,eff:null,desc:'星の光で攻撃',emoji:'⭐'},
fairyDance:{name:'ようせいのまい',type:'fairy',power:0,pp:15,acc:100,eff:'raiseAtk',desc:'こうげきを上げる',emoji:'🧚'},
starlightEx:{name:'スターライト',type:'fairy',power:80,pp:12,acc:100,eff:null,desc:'聖なる光',emoji:'💫'},
divinePulse:{name:'ディバインパルス',type:'fairy',power:100,pp:5,acc:100,eff:null,desc:'強力な聖なる波',emoji:'✨'},
dragonBreath:{name:'りゅうのいぶき',type:'dragon',power:62,pp:20,acc:100,eff:null,desc:'竜の息',emoji:'🌬️'},
dragonDance:{name:'りゅうのぶとう',type:'dragon',power:0,pp:15,acc:100,eff:'raiseAtk',desc:'こうげきを上げる',emoji:'💃'},
dragonClaw:{name:'りゅうのつめ',type:'dragon',power:88,pp:10,acc:100,eff:null,desc:'竜の爪',emoji:'⚔️'},
flameBreath:{name:'ほのおのいぶき',type:'fire',power:62,pp:20,acc:100,eff:'burn10',desc:'炎の息。やけどの可能性',emoji:'🔥'},
infernoBlast:{name:'インフェルノ',type:'fire',power:120,pp:5,acc:90,eff:null,desc:'最強の炎',emoji:'🌋'},
haunt:{name:'のろいのひとみ',type:'ghost',power:50,pp:30,acc:100,eff:null,desc:'怖い目で攻撃',emoji:'👁️'},
ghostStrike:{name:'ゆうれいあたり',type:'ghost',power:72,pp:15,acc:100,eff:null,desc:'ゴーストの力',emoji:'👻'},
hypnosis:{name:'ねむりのまじない',type:'ghost',power:0,pp:10,acc:60,eff:'sleep',desc:'眠らせる',emoji:'💤'},
voidRay:{name:'かいめつのひかり',type:'ghost',power:95,pp:5,acc:100,eff:null,desc:'強力なゴースト',emoji:'🌑'},
shadowBurst:{name:'シャドウバースト',type:'ghost',power:80,pp:10,acc:100,eff:null,desc:'影の爆発',emoji:'🌒'},
starExplosion:{name:'スターエクスプロード',type:'ghost',power:120,pp:5,acc:90,eff:null,desc:'星を爆発',emoji:'💫'},
vineWhip:{name:'つるしばき',type:'grass',power:45,pp:25,acc:100,eff:null,desc:'つるで攻撃',emoji:'🌿'},
leafBlade:{name:'はっぱのやいば',type:'grass',power:90,pp:15,acc:100,eff:null,desc:'葉の刃',emoji:'🍃'},
spore:{name:'ねむりごな',type:'grass',power:0,pp:15,acc:100,eff:'sleep',desc:'眠らせる',emoji:'🍄'},
naturePower:{name:'だいしぜん',type:'grass',power:80,pp:10,acc:100,eff:null,desc:'自然の力',emoji:'🌱'},
waterGun:{name:'みずうち',type:'water',power:40,pp:25,acc:100,eff:null,desc:'水を撃ち出す',emoji:'💧'},
bubble:{name:'あわ',type:'water',power:40,pp:30,acc:100,eff:'lowerSpd',desc:'あわ攻撃',emoji:'🫧'},
aquaJet:{name:'すいりゅうダッシュ',type:'water',power:65,pp:15,acc:100,eff:null,desc:'素早い水撃',emoji:'🌊'},
hydroPump:{name:'すいりゅうほう',type:'water',power:110,pp:5,acc:80,eff:null,desc:'強力な砲撃',emoji:'🌀'},
iceBeam:{name:'フロストビーム',type:'water',power:90,pp:10,acc:100,eff:'para10',desc:'氷の光線',emoji:'🧊'},
thunderShock:{name:'でんきショック',type:'electric',power:40,pp:30,acc:100,eff:'para10',desc:'電気ショック',emoji:'⚡'},
spark:{name:'スパーク',type:'electric',power:65,pp:20,acc:100,eff:'para20',desc:'電気で攻撃',emoji:'🔌'},
thunderbolt:{name:'らいげき',type:'electric',power:90,pp:15,acc:100,eff:'para10',desc:'雷撃',emoji:'⚡'},
thunder:{name:'いかずち',type:'electric',power:110,pp:10,acc:70,eff:null,desc:'最強の雷撃',emoji:'🌩️'},
voltTackle:{name:'でんげきタックル',type:'electric',power:120,pp:5,acc:100,eff:'para20',desc:'電撃体当たり',emoji:'💥'},
poisonGas:{name:'どくガス',type:'poison',power:0,pp:20,acc:90,eff:'poison',desc:'相手を毒状態にする',emoji:'☠️'},
poisonJab:{name:'どくのつき',type:'poison',power:65,pp:20,acc:100,eff:'poison30',desc:'毒のトゲで突く。毒の可能性',emoji:'🦂'},
confuseRay:{name:'まよいのひかり',type:'ghost',power:0,pp:10,acc:100,eff:'confuse',desc:'相手を混乱させる',emoji:'🌀'},
};
/* レベル習得テーブル: [習得レベル, 技ID]。レベルアップ時に新しい技を覚え、
   4つ埋まっている場合は入れ替えUI（ov-learn）で選ぶ。 */
const LEARN={
egg:[[1,'tackle']],
A:[[1,'tackle'],[1,'cuteWink'],[5,'rollUp'],[9,'starlight'],[13,'fairyDance']],
AA:[[1,'cuteWink'],[1,'rollUp'],[7,'starlight'],[12,'fairyDance'],[18,'starlightEx'],[24,'divinePulse']],
AAA:[[1,'fairyDance'],[1,'starlightEx'],[1,'rollUp'],[20,'divinePulse'],[36,'starlight']],
B:[[1,'scratch'],[1,'dragonBreath'],[6,'growl'],[10,'dragonDance'],[14,'dragonClaw']],
BB:[[1,'dragonBreath'],[1,'dragonDance'],[8,'flameBreath'],[14,'dragonClaw'],[22,'infernoBlast']],
BBB:[[1,'dragonDance'],[1,'dragonClaw'],[1,'flameBreath'],[24,'infernoBlast']],
C:[[1,'haunt'],[1,'ghostStrike'],[6,'hypnosis'],[11,'confuseRay'],[15,'voidRay']],
CC:[[1,'ghostStrike'],[1,'hypnosis'],[9,'confuseRay'],[15,'voidRay'],[21,'shadowBurst'],[27,'poisonGas']],
CCA:[[1,'hypnosis'],[1,'voidRay'],[1,'shadowBurst'],[26,'starExplosion'],[32,'confuseRay']],
GR1:[[1,'tackle'],[1,'vineWhip'],[5,'growl'],[9,'spore'],[13,'poisonJab']],
GR2:[[1,'vineWhip'],[1,'spore'],[8,'poisonJab'],[14,'leafBlade'],[20,'naturePower'],[26,'poisonGas']],
WA1:[[1,'tackle'],[1,'waterGun'],[5,'bubble'],[10,'aquaJet'],[14,'iceBeam']],
WA2:[[1,'waterGun'],[1,'aquaJet'],[9,'iceBeam'],[16,'hydroPump'],[22,'bubble']],
EL1:[[1,'tackle'],[1,'thunderShock'],[5,'growl'],[10,'spark']],
EL2:[[1,'spark'],[1,'thunderbolt'],[12,'thunder'],[20,'voltTackle'],[26,'thunderShock']],
};
function learnedAt(sp,lv){
  const t=LEARN[sp];if(!t)return null;
  const out=[];t.forEach(([l,id])=>{if(l<=lv&&!out.includes(id))out.push(id)});
  return out;
}
const ITEMS_DEF={
orb:{name:'オーブ',type:'ball',emoji:'🔮',desc:'モンスターを捕まえる基本のボール',catchMul:1,price:200},
goodOrb:{name:'グッドオーブ',type:'ball',emoji:'💠',desc:'少し捕まえやすいボール',catchMul:1.5,price:600},
superOrb:{name:'スーパーオーブ',type:'ball',emoji:'💎',desc:'とても捕まえやすいボール',catchMul:2.5,price:1200},
potion:{name:'キズぐすり',type:'heal',emoji:'🧪',desc:'HPを30回復する',healHp:30,price:300},
superPot:{name:'スーパーぐすり',type:'heal',emoji:'💊',desc:'HPを80回復する',healHp:80,price:700},
fullPot:{name:'まんたんくすり',type:'heal',emoji:'✨',desc:'HPを完全に回復する',healHp:9999,price:2500},
antidote:{name:'どくけし',type:'status',emoji:'💚',desc:'毒・やけどを治す',cureStatus:['burn','poison'],price:100},
paraHeal:{name:'まひなおし',type:'status',emoji:'💛',desc:'まひを治す',cureStatus:['paralysis'],price:100},
awakener:{name:'ねむけさまし',type:'status',emoji:'🔔',desc:'ねむりを治す',cureStatus:['sleep'],price:250},
fullHeal:{name:'なんでもなおし',type:'status',emoji:'🌟',desc:'すべての状態異常を治す',cureStatus:['all'],price:600},
revive:{name:'げんきのかけら',type:'heal',emoji:'💫',desc:'ひんしのモンスターをHP半分で復活',healHp:'revive',price:1500},
};
const SHOP_STOCKS={
hanada:['potion','orb','antidote'],
kuchiba:['potion','superPot','goodOrb','paraHeal'],
tamamushi:['potion','superPot','fullPot','goodOrb','antidote','paraHeal','awakener'],
yamabuki:['superPot','fullPot','goodOrb','superOrb','fullHeal'],
glen:['superPot','fullPot','superOrb','fullHeal','revive'],
sekiei:['fullPot','superOrb','fullHeal','revive'],
};
const LOCS=[
{id:'masara',name:'ハルカゼ町',emoji:'🏡',type:'town',desc:'旅の始まりの町。ヒイラギ博士の研究所がある。',mapPos:{x:162,y:455},adj:['route1'],wild:[],heal:true,shop:null,alwaysUnlocked:true},
{id:'route1',name:'1番道路',emoji:'🌿',type:'route',desc:'草がしげる最初の道。冒険の始まりの場所。',mapPos:{x:162,y:395},adj:['masara','hanada'],wild:[{sp:'A',mn:3,mx:7,r:.4},{sp:'GR1',mn:2,mx:6,r:.4},{sp:'WA1',mn:3,mx:6,r:.2}],
trainers:[
{id:'tr_ryo1',name:'ライバルのリョウ',emoji:'👦',role:'rival',pre:'まってたよ！ぼくが最初のライバルだ！ヒイラギ博士にもらった仲間で勝負だ！',post:'くっ！やるじゃないか…でもまだ負けないからな！',rewardMoney:300,rewardOrbs:1,rewardExp:80,partyFn:(s)=>[{sp:{A:'B',B:'C',C:'A'}[s]||'B',lv:6}]},
]},
{id:'hanada',name:'ミナモシティ',emoji:'🌊',type:'gym',desc:'湖のほとりの町。みずモンスターが集まる場所。',mapPos:{x:75,y:340},adj:['route1','iwayard'],wild:[{sp:'WA1',mn:5,mx:10,r:.7},{sp:'A',mn:4,mx:8,r:.3}],wildWater:[{sp:'WA1',mn:5,mx:11,r:.8},{sp:'WA2',mn:9,mx:12,r:.2}],heal:true,shop:'hanada',gymBadge:{id:'water_badge',name:'しずくバッジ',emoji:'💧'},
trainers:[
{id:'gym1_tr1',name:'ジムトレーナー ミサ',emoji:'👧',role:'trainer',pre:'ミズキさんの代わりに相手してあげる！',post:'すごい！ミズキさんのところへ行って！',rewardMoney:400,rewardOrbs:0,rewardExp:120,party:[{sp:'WA1',lv:10},{sp:'WA1',lv:12}]},
{id:'gym1_leader',name:'ジムリーダー ミズキ',emoji:'💧',role:'gymleader',pre:'ようこそミナモシティジムへ。水の流れは止められない…かかってきなさい！',post:'すばらしい！このしずくバッジを受け取って！',rewardMoney:1500,rewardOrbs:3,rewardExp:400,party:[{sp:'WA1',lv:14},{sp:'WA2',lv:17}],badge:'water_badge'},
]},
{id:'iwayard',name:'岩山の洞窟',emoji:'🪨',type:'cave',desc:'薄暗い岩山の洞窟。迷子に気をつけて！',mapPos:{x:155,y:290},adj:['hanada','kuchiba'],wild:[{sp:'GR1',mn:8,mx:13,r:.5},{sp:'C',mn:7,mx:12,r:.5}],
trainers:[
{id:'cave_tr1',name:'ハイカー タケシ',emoji:'🧗',role:'trainer',pre:'この洞窟は俺のなわばりだ！',post:'まいった…通ってよし！',rewardMoney:500,rewardOrbs:0,rewardExp:200,party:[{sp:'GR1',lv:11},{sp:'GR1',lv:13}]},
]},
{id:'kuchiba',name:'イナズマシティ',emoji:'⚡',type:'gym',desc:'工業都市。電気が街中に流れている。',mapPos:{x:245,y:290},adj:['iwayard','route3'],wild:[{sp:'EL1',mn:10,mx:16,r:.65},{sp:'WA1',mn:9,mx:14,r:.35}],wildWater:[{sp:'WA1',mn:9,mx:15,r:1}],heal:true,shop:'kuchiba',gymBadge:{id:'thunder_badge',name:'いかずちバッジ',emoji:'⚡'},
trainers:[
{id:'gym2_tr1',name:'ジムトレーナー デン',emoji:'👦',role:'trainer',pre:'電気を舐めると感電するぞ！',post:'うわあ！でんきが…',rewardMoney:600,rewardOrbs:0,rewardExp:300,party:[{sp:'EL1',lv:18},{sp:'EL1',lv:20}]},
{id:'gym2_leader',name:'ジムリーダー ライデン',emoji:'⚡',role:'gymleader',pre:'稲妻の速さで挑んでこい！電気の試練に耐えられるか？',post:'まさか負けるとは！このいかずちバッジを渡そう！',rewardMoney:2000,rewardOrbs:3,rewardExp:600,party:[{sp:'EL1',lv:22},{sp:'EL2',lv:25}],badge:'thunder_badge'},
]},
{id:'route3',name:'3番道路',emoji:'🌳',type:'route',desc:'緑あふれる森の道。さまざまなモンスターが生息する。',mapPos:{x:245,y:235},adj:['kuchiba','tamamushi'],wild:[{sp:'GR1',mn:14,mx:20,r:.45},{sp:'EL1',mn:14,mx:18,r:.35},{sp:'WA1',mn:13,mx:18,r:.2}],
trainers:[
{id:'tr_ryo2',name:'ライバルのリョウ',emoji:'👦',role:'rival',pre:'また会ったね！ジム2つ倒したんだ。まだ負けないぞ！',post:'くそっ…また負けた。絶対追いつく！',rewardMoney:1200,rewardOrbs:1,rewardExp:600,partyFn:(s)=>[{sp:({A:'AA',B:'BB',C:'CC'}[({A:'B',B:'C',C:'A'}[s]||'B')])||'AA',lv:22},{sp:'EL1',lv:20}]},
{id:'route3_tr1',name:'ハイカー マキ',emoji:'🏕️',role:'trainer',pre:'冒険者同士で勝負しよう！',post:'お見事！またどこかで！',rewardMoney:800,rewardOrbs:0,rewardExp:400,party:[{sp:'GR1',lv:18},{sp:'GR2',lv:20}]},
]},
{id:'tamamushi',name:'ミドリハシティ',emoji:'🌿',type:'gym',desc:'花と緑の都市。自然豊かな場所。',mapPos:{x:300,y:178},adj:['route3','haunted'],wild:[{sp:'GR1',mn:18,mx:25,r:.5},{sp:'GR2',mn:15,mx:22,r:.5}],heal:true,shop:'tamamushi',gymBadge:{id:'leaf_badge',name:'わかばバッジ',emoji:'🌿'},
trainers:[
{id:'gym3_tr1',name:'ジムトレーナー モリ',emoji:'🌳',role:'trainer',pre:'自然の力を見せてあげる！',post:'自然には逆らえないと思ったのに…',rewardMoney:900,rewardOrbs:0,rewardExp:500,party:[{sp:'GR1',lv:23},{sp:'GR2',lv:26}]},
{id:'gym3_leader',name:'ジムリーダー ハナコ',emoji:'🌿',role:'gymleader',pre:'緑の精霊よ力を貸して！あなたも自然の一部となりなさい！',post:'すばらしい！このわかばバッジ、あなたにふさわしいわ！',rewardMoney:2500,rewardOrbs:4,rewardExp:900,party:[{sp:'GR1',lv:27},{sp:'GR2',lv:31},{sp:'GR1',lv:28}],badge:'leaf_badge'},
]},
{id:'haunted',name:'幽霊タワー',emoji:'👻',type:'dungeon',desc:'怪しい塔。謎の幽霊が現れると噂がある。',mapPos:{x:203,y:165},adj:['tamamushi','yamabuki'],wild:[{sp:'C',mn:22,mx:30,r:.6},{sp:'CC',mn:18,mx:26,r:.4}],
trainers:[
{id:'ghost_tr1',name:'ホラーマニア ヤミ',emoji:'🕯️',role:'trainer',pre:'闇の力を見せてやろう！',post:'ひええ！お化けよりもあなたの方が怖い！',rewardMoney:1000,rewardOrbs:0,rewardExp:600,party:[{sp:'C',lv:25},{sp:'CC',lv:22}]},
]},
{id:'yamabuki',name:'ミヤコシティ',emoji:'🏙️',type:'gym',desc:'大都会。ジムリーダーはゴーストを使いこなす。',mapPos:{x:112,y:178},adj:['haunted','route4'],wild:[{sp:'C',mn:24,mx:30,r:.5},{sp:'CC',mn:22,mx:28,r:.5}],heal:true,shop:'yamabuki',gymBadge:{id:'shadow_badge',name:'かげバッジ',emoji:'👁️'},
trainers:[
{id:'gym4_tr1',name:'ジムトレーナー カゲ',emoji:'🌑',role:'trainer',pre:'影の中に隠れていろ！',post:'こんな…影も通じない…',rewardMoney:1200,rewardOrbs:0,rewardExp:700,party:[{sp:'CC',lv:28},{sp:'C',lv:30}]},
{id:'gym4_leader',name:'ジムリーダー レイ',emoji:'👁️',role:'gymleader',pre:'…見えるか？影の向こうに何がある？見えるものだけが真実ではない。',post:'…あなたは本物を見た。このかげバッジを。',rewardMoney:3000,rewardOrbs:4,rewardExp:1200,party:[{sp:'C',lv:30},{sp:'CC',lv:34},{sp:'C',lv:32}],badge:'shadow_badge'},
]},
{id:'route4',name:'4番道路',emoji:'🌋',type:'route',desc:'山岳地帯への道。険しい道のりが続く。',mapPos:{x:75,y:122},adj:['yamabuki','glen'],wild:[{sp:'BB',mn:28,mx:36,r:.5},{sp:'GR2',mn:28,mx:35,r:.3},{sp:'EL2',mn:28,mx:35,r:.2}],
trainers:[
{id:'route4_tr1',name:'クライマー ガンテツ',emoji:'🏔️',role:'trainer',pre:'山の過酷さを教えてやる！',post:'山よりも険しい相手がいたとは…',rewardMoney:1500,rewardOrbs:0,rewardExp:900,party:[{sp:'BB',lv:30},{sp:'GR2',lv:32}]},
]},
{id:'glen',name:'ヒバナシティ',emoji:'🔥',type:'gym',desc:'火山の麓の町。炎が絶えない熱い場所。',mapPos:{x:52,y:70},adj:['route4','lastroad'],wild:[{sp:'BB',mn:32,mx:40,r:.6},{sp:'BBB',mn:30,mx:36,r:.4}],heal:true,shop:'glen',gymBadge:{id:'flame_badge',name:'ほのおバッジ',emoji:'🔥'},
trainers:[
{id:'gym5_tr1',name:'ジムトレーナー エンジ',emoji:'🌋',role:'trainer',pre:'炎の洗礼を受けろ！',post:'うわっ！お前の炎の方が熱い！',rewardMoney:1800,rewardOrbs:0,rewardExp:1100,party:[{sp:'BB',lv:36},{sp:'BBB',lv:32}]},
{id:'gym5_leader',name:'ジムリーダー カエン',emoji:'🔥',role:'gymleader',pre:'俺の炎は消えることがない！お前の覚悟を見せてみろ！',post:'…熱い戦いだった。このほのおバッジ、堂々と受け取れ！',rewardMoney:4000,rewardOrbs:5,rewardExp:1800,party:[{sp:'B',lv:35},{sp:'BB',lv:38},{sp:'BBB',lv:42}],badge:'flame_badge'},
]},
{id:'lastroad',name:'ラストロード',emoji:'🌌',type:'route',desc:'チャンピオンへの最後の道。強敵が待ち受ける。',mapPos:{x:162,y:55},adj:['glen','sekiei'],wild:[{sp:'AAA',mn:38,mx:46,r:.35},{sp:'BBB',mn:38,mx:44,r:.35},{sp:'CCA',mn:36,mx:44,r:.3}],
trainers:[
{id:'tr_ryo3',name:'ライバルのリョウ',emoji:'👦',role:'rival',pre:'ついに…ここまで来たね。今度こそ全力で来い！',post:'…負けた。でも君ならきっとチャンピオンになれる。行け！',rewardMoney:5000,rewardOrbs:3,rewardExp:3000,partyFn:(s)=>{const m={A:'AAA',B:'BBB',C:'CCA'};return[{sp:m[s]||'AAA',lv:46},{sp:'EL2',lv:44},{sp:'WA2',lv:44}]}},
]},
{id:'sekiei',name:'オウカン高原',emoji:'🏔️',type:'league',desc:'ライズリーグ本拠地。5つのバッジが必要。',mapPos:{x:290,y:35},adj:['lastroad'],wild:[],heal:true,shop:'sekiei',requireBadges:['water_badge','thunder_badge','leaf_badge','shadow_badge','flame_badge'],eliteFour:true},
];
const ELITE_FOUR=[
{id:'e4_vain',name:'四傑 ヴェイン',emoji:'👁️',pre:'よく来た、挑戦者よ。我の影に飲まれてみよ…',post:'…強い。先に進む資格がある。',rewardMoney:4000,rewardOrbs:0,rewardExp:4000,party:[{sp:'CC',lv:44},{sp:'CCA',lv:48}]},
{id:'e4_ria',name:'四傑 ライア',emoji:'🐉',pre:'竜の咆哮が聞こえるか？我が誇りをかけて戦う！',post:'見事だ…竜をも超える力があったか。',rewardMoney:4500,rewardOrbs:0,rewardExp:4500,party:[{sp:'BB',lv:46},{sp:'BBB',lv:50}]},
{id:'e4_siel',name:'四傑 シエル',emoji:'🌟',pre:'星の加護が我にある。その輝きに耐えられるかしら？',post:'あなたは本当に輝いている。先へ進みなさい！',rewardMoney:5000,rewardOrbs:0,rewardExp:5000,party:[{sp:'AA',lv:48},{sp:'AAA',lv:52}]},
{id:'e4_zefia',name:'四傑 ゼフィア',emoji:'🌊',pre:'全ての力を使って挑もう。これが四傑の証だ！',post:'完敗だ…チャンピオンが待っている。行け！',rewardMoney:5500,rewardOrbs:0,rewardExp:5500,party:[{sp:'WA2',lv:50},{sp:'GR2',lv:48},{sp:'EL2',lv:52}]},
{id:'champion_aria',name:'チャンピオン アリア',emoji:'👑',isChampion:true,pre:'待っていたわ。あなたが来ることはずっと分かっていた。全力でかかってきなさい！',post:'すごい…！本当に私を倒した！あなたこそ新しいチャンピオン！これからはあなたが守るのよ、この世界を！🎊',rewardMoney:10000,rewardOrbs:10,rewardExp:10000,party:[{sp:'AAA',lv:55},{sp:'BBB',lv:55},{sp:'CCA',lv:58}]},
];
let G={playerName:'ゆうしゃ',starterSp:'A',currentLoc:'masara',party:[],box:[],orbs:5,goodOrbs:0,superOrbs:0,items:{},money:1000,badges:[],defeatedTrainers:[],e4Progress:0,flags:{},seen:[],caught:[],ach:[]};
let BT=null,pendCatch=null,dlgCb=null,busy=false,lvUpQueue=[],evoQueue=[],learnQueue=[],curScreen='sc-title',curLocId=null,pendBadge=null,curShopId=null;
const SK='mrise_unified_v1';
const SLOT_KEYS=['mrise_unified_v1','mrise_unified_v1_slot2','mrise_unified_v1_slot3'];
const LEGACY_SLOT_KEYS=['mrise_v5','mrise_v5_slot2','mrise_v5_slot3'];
let curSlot=0;
/* 旧バージョン（モンスターライズ / モンスターライズ2）のセーブを引き継ぐ。
   旧キーは両作とも同じ G 形式なので、不足フィールドを補って新キーへコピーする。
   失敗しても例外で落とさず、新規開始できるようにする。旧データは消さない。 */
function migrateLegacySaves(){
  SLOT_KEYS.forEach((newKey,i)=>{
    try{
      if(localStorage.getItem(newKey))return;
      const raw=localStorage.getItem(LEGACY_SLOT_KEYS[i]);
      if(!raw)return;
      const old=JSON.parse(raw);
      if(!old||typeof old!=='object'||!Array.isArray(old.party))return;
      const base={playerName:'ゆうしゃ',starterSp:'A',currentLoc:'masara',party:[],box:[],orbs:5,goodOrbs:0,superOrbs:0,items:{},money:1000,badges:[],defeatedTrainers:[],e4Progress:0,flags:{},seen:[],caught:[],ach:[]};
      const merged=Object.assign(base,old);
      merged.flags=merged.flags||{};merged.ach=Array.isArray(merged.ach)?merged.ach:[];
      merged.box=Array.isArray(merged.box)?merged.box:[];merged.items=merged.items||{};
      localStorage.setItem(newKey,JSON.stringify(merged));
    }catch(e){/* 移行失敗時は無視して新規開始可能にする */}
  });
}
try{migrateLegacySaves()}catch(e){}
function slotKey(){return SLOT_KEYS[curSlot]||SLOT_KEYS[0]}
let lastSaveFlash=0;
function save(){try{localStorage.setItem(slotKey(),JSON.stringify(G))}catch(e){}
  const now=Date.now();if(now-lastSaveFlash>3500){lastSaveFlash=now;const ind=document.getElementById('save-ind');if(ind){ind.style.opacity='1';setTimeout(()=>{ind.style.opacity='0'},1100)}}}
function hasSave(){return SLOT_KEYS.some(k=>!!localStorage.getItem(k))}
function slotData(i){try{const s=localStorage.getItem(SLOT_KEYS[i]);return s?JSON.parse(s):null}catch(e){return null}}
function loadSave(slot){try{const s=localStorage.getItem(SLOT_KEYS[slot==null?curSlot:slot]);if(!s)return false;G={playerName:'ゆうしゃ',starterSp:'A',currentLoc:'masara',party:[],box:[],orbs:5,goodOrbs:0,superOrbs:0,items:{},money:1000,badges:[],defeatedTrainers:[],e4Progress:0,flags:{},seen:[],caught:[],ach:[]};Object.assign(G,JSON.parse(s));G.ach=Array.isArray(G.ach)?G.ach:[];G.flags=G.flags||{};if(slot!=null)curSlot=slot;return true}catch(e){return false}}
/* ===== 設定（サウンド／バトル速度） ===== */
let SETTINGS={sound:true,speed:1};
try{const ss=localStorage.getItem('mrise_settings');if(ss)SETTINGS=Object.assign(SETTINGS,JSON.parse(ss))}catch(e){}
function saveSettings(){try{localStorage.setItem('mrise_settings',JSON.stringify(SETTINGS))}catch(e){}}
function refreshSetUI(){
  const snd=document.getElementById('set-sound');if(snd){snd.textContent=SETTINGS.sound?'🔊 サウンド ON':'🔇 サウンド OFF';snd.classList.toggle('on',!!SETTINGS.sound)}
  const spd=document.getElementById('set-speed');if(spd){spd.textContent=SETTINGS.speed===2?'⏩ バトル速度 はやい':'▶ バトル速度 ふつう';spd.classList.toggle('on',SETTINGS.speed===2)}
  const bs=document.getElementById('btl-snd');if(bs)bs.textContent=SETTINGS.sound?'🔊':'🔇';
  const bp=document.getElementById('btl-spd');if(bp)bp.textContent=SETTINGS.speed===2?'⏩':'▶';
}
function toggleSound(){SETTINGS.sound=!SETTINGS.sound;saveSettings();refreshSetUI();if(SETTINGS.sound)sfx('select')}
function toggleSpeed(){SETTINGS.speed=SETTINGS.speed===2?1:2;saveSettings();refreshSetUI();sfx('select');showToast(SETTINGS.speed===2?'バトル速度：はやい':'バトル速度：ふつう')}
function icons(){if(window.lucide)lucide.createIcons()}
/* ===== WebAudio 効果音 ===== */
let AC=null,noiseBuf=null;
function acInit(){if(AC)return AC;try{AC=new (window.AudioContext||window.webkitAudioContext)();const len=AC.sampleRate*0.4;noiseBuf=AC.createBuffer(1,len,AC.sampleRate);const d=noiseBuf.getChannelData(0);for(let i=0;i<len;i++)d[i]=Math.random()*2-1}catch(e){AC=null}return AC}
function beep(f,dur,type,vol,delay,slideTo){if(!SETTINGS.sound)return;const ac=acInit();if(!ac)return;try{if(ac.state==='suspended')ac.resume();const t=ac.currentTime+(delay||0);const o=ac.createOscillator(),g=ac.createGain();o.type=type||'square';o.frequency.setValueAtTime(f,t);if(slideTo)o.frequency.exponentialRampToValueAtTime(Math.max(20,slideTo),t+dur);g.gain.setValueAtTime(vol||.045,t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g);g.connect(ac.destination);o.start(t);o.stop(t+dur+.02)}catch(e){}}
function noiseHit(dur,vol,freq){if(!SETTINGS.sound)return;const ac=acInit();if(!ac||!noiseBuf)return;try{if(ac.state==='suspended')ac.resume();const src=ac.createBufferSource();src.buffer=noiseBuf;const fl=ac.createBiquadFilter();fl.type='lowpass';fl.frequency.value=freq||900;const g=ac.createGain();g.gain.setValueAtTime(vol||.12,ac.currentTime);g.gain.exponentialRampToValueAtTime(.0001,ac.currentTime+dur);src.connect(fl);fl.connect(g);g.connect(ac.destination);src.start();src.stop(ac.currentTime+dur+.02)}catch(e){}}
function sfx(name){
  if(!SETTINGS.sound)return;
  switch(name){
    case 'select':beep(660,.06,'square',.03);break;
    case 'cancel':beep(240,.09,'square',.035);break;
    case 'hit':noiseHit(.13,.13,850);beep(160,.13,'triangle',.1,0,70);break;
    case 'crit':noiseHit(.2,.17,1400);beep(880,.09,'square',.05);beep(1320,.12,'square',.05,.06);break;
    case 'super':beep(300,.22,'sawtooth',.045,0,980);noiseHit(.18,.09,1600);break;
    case 'status':beep(520,.1,'sine',.05);beep(390,.13,'sine',.05,.08);break;
    case 'heal':beep(660,.11,'sine',.055);beep(880,.16,'sine',.055,.09);break;
    case 'faint':beep(420,.4,'triangle',.07,0,60);break;
    case 'throw':beep(280,.25,'sine',.05,0,920);break;
    case 'shake':beep(190,.07,'square',.028);break;
    case 'catch':[523,659,784,1047].forEach((f,i)=>beep(f,.13,'square',.045,i*.1));break;
    case 'lvup':[523,659,784,1047,1319].forEach((f,i)=>beep(f,.14,'triangle',.055,i*.08));break;
    case 'evo':[392,523,659,784,1047,1319,1568].forEach((f,i)=>beep(f,.2,'sine',.045,i*.11));break;
    case 'badge':[659,784,988,1319].forEach((f,i)=>beep(f,.17,'square',.05,i*.11));beep(1568,.3,'square',.05,.46);break;
    case 'win':[523,659,784,1047,784,1047,1319,1568].forEach((f,i)=>beep(f,.19,'triangle',.055,i*.12));break;
    case 'buy':beep(988,.07,'square',.045);beep(1319,.13,'square',.045,.06);break;
    case 'healCenter':[659,784,988,784,988,1175].forEach((f,i)=>beep(f,.13,'sine',.05,i*.09));break;
    case 'ach':[784,988,1175,1568].forEach((f,i)=>beep(f,.15,'triangle',.05,i*.09));break;
  }
}
function scaleStat(b,lv){return Math.max(1,Math.floor(b*(1+lv*.055)*(lv/14+.78)))}
function expForLv(lv){return Math.floor(50*Math.pow(Math.max(1,lv-1),2))}
function expNeeded(lv){return expForLv(lv+1)-expForLv(lv)}
function alive(m){return m.hp>0}
function hpPct(m){return m.hp/m.maxHp}
function hpCls(m){const p=hpPct(m);return p>.5?'hp-high':p>.25?'hp-mid':'hp-low'}
function mname(m){return m.nick||M[m.sp].name}
function mtype(m){return M[m.sp].type}
function buffMul(n){return[.25,.28,.33,.4,.5,.67,1,1.5,2,2.5,3][Math.min(10,Math.max(0,n+5))]||1}
function xpPct(m){const n=expNeeded(m.lv);return n>0?Math.min(100,Math.round((m.exp-expForLv(m.lv))/n*100)):0}
function makeMon(sp,lv){const d=M[sp];const mh=scaleStat(d.base.hp,lv);return{sp,nick:null,lv,exp:expForLv(lv),hp:mh,maxHp:mh,atk:scaleStat(d.base.atk,lv),def:scaleStat(d.base.def,lv),spd:scaleStat(d.base.spd,lv),status:null,aTurns:0,atkBuf:0,defBuf:0,spdBuf:0,moves:buildMoves(sp,lv)}}
function buildMoves(sp,lv){
  const ids=learnedAt(sp,lv);
  if(ids&&ids.length)return ids.slice(-4).map(id=>({id,pp:MV[id].pp,maxPp:MV[id].pp}));
  const all=(M[sp].moves||[]);const slots=Math.min(4,Math.max(1,Math.ceil(lv/5)));return all.slice(0,slots).map(id=>({id,pp:MV[id].pp,maxPp:MV[id].pp}));
}
function calcDmg(atk,def,mv){
  const md=MV[mv.id];if(!md.power)return{dmg:0,eff:1,crit:false};
  const a=atk.atk*buffMul(atk.atkBuf)*(atk.status==='burn'?.5:1);
  const d=def.def*buffMul(def.defBuf);
  const base=Math.floor((atk.lv*2/5+2)*md.power*(a/d)/50+2);
  const eff=typeEff(md.type,mtype(def));
  const stab=md.type===mtype(atk)?1.5:1;
  const crit=Math.random()<.0625?1.5:1;
  const rand=.85+Math.random()*.15;
  return{dmg:Math.max(1,Math.floor(base*eff*stab*crit*rand)),eff,crit:crit>1};
}
function applyEff(eff,target,user){
  if(!eff)return'';
  if(eff==='lowerAtk'){target.atkBuf=Math.max(-5,target.atkBuf-1);return`\n${mname(target)}のこうげきが さがった！`}
  if(eff==='lowerSpd'){target.spdBuf=Math.max(-5,(target.spdBuf||0)-1);return`\n${mname(target)}のすばやさが さがった！`}
  if(eff==='raiseDef'){user.defBuf=Math.min(5,user.defBuf+1);return`\n${mname(user)}のぼうぎょが あがった！`}
  if(eff==='raiseAtk'){user.atkBuf=Math.min(5,user.atkBuf+1);return`\n${mname(user)}のこうげきが あがった！`}
  if(eff==='sleep'&&!target.status){target.status='sleep';target.aTurns=2+Math.floor(Math.random()*2);return`\n${mname(target)}は ねむってしまった！💤`}
  if(eff==='burn10'&&!target.status&&Math.random()<.1){target.status='burn';return`\n${mname(target)}は やけどした！🔥`}
  if(eff==='para10'&&!target.status&&Math.random()<.1){target.status='paralysis';return`\n${mname(target)}は まひした！⚡`}
  if(eff==='para20'&&!target.status&&Math.random()<.2){target.status='paralysis';return`\n${mname(target)}は まひした！⚡`}
  if(eff==='poison'&&!target.status){target.status='poison';return`\n${mname(target)}は どくをあびた！☠️`}
  if(eff==='poison30'&&!target.status&&Math.random()<.3){target.status='poison';return`\n${mname(target)}は どくをあびた！☠️`}
  if(eff==='confuse'&&!(target.conf>0)){target.conf=3;return`\n${mname(target)}は こんらんした！🌀`}
  return'';
}
/* ダメージ技の追加効果（やけど/まひ/毒の確率付与）専用ゲート */
function applyHitEff(eff,target,user){
  if(!eff)return'';
  if(!/^(burn|para|poison)\d+$/.test(eff))return'';
  return applyEff(eff,target,user);
}
/* 混乱チェック: true を返したらそのターンの行動は消費される */
async function confusionCheck(m,side){
  if(!(m.conf>0))return false;
  m.conf--;
  if(m.conf<=0){setMsg(`${mname(m)}の\nこんらんが とけた！`);await wait(700);return false}
  setMsg(`${mname(m)}は\nこんらんしている…`);
  await wait(700);
  if(Math.random()<1/3){
    const dmg=Math.max(1,Math.floor(((m.lv*2/5+2)*40*(m.atk/Math.max(1,m.def)))/50+2));
    m.hp=Math.max(0,m.hp-dmg);
    setMsg(`${mname(m)}は こんらんして\n自分を攻撃した！ ${dmg}ダメージ！`);
    hitAnim(side);updateHpBar(m,side);sfx('hit');
    await wait(1000);
    return true;
  }
  return false;
}
function addSeen(sp){if(!G.seen.includes(sp))G.seen.push(sp)}
function addCaught(sp){if(!G.caught.includes(sp))G.caught.push(sp)}
function healParty(){G.party.forEach(m=>{m.hp=m.maxHp;m.status=null;m.moves.forEach(mv=>mv.pp=mv.maxPp)});save()}
function getTotalBalls(){return(G.orbs||0)+(G.goodOrbs||0)+(G.superOrbs||0)}
function getFirstAlive(party){return party.find(m=>alive(m))||null}
function wait(ms){return new Promise(r=>setTimeout(r,SETTINGS.speed===2?ms*0.45:ms))}
function showScreen(id){document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));document.getElementById(id).classList.add('active');curScreen=id;updateHdr(id);icons();if(id==='sc-title'&&typeof refreshContBtn==='function')refreshContBtn()}
function updateHdr(id){
  const L={'sc-title':'ホーム','sc-intro':'もどる','sc-map':'マップ','sc-loc':'もどる','sc-field':'もどる','sc-battle':'バトル中','sc-party':'もどる','sc-dex':'もどる','sc-bag':'もどる','sc-online':'もどる'};
  const T={'sc-title':'MONSTER RISE','sc-intro':'NEW GAME','sc-map':'WORLD MAP','sc-loc':'LOCATION','sc-field':'FIELD','sc-battle':'BATTLE','sc-party':'PARTY','sc-dex':'MONSTER DEX','sc-bag':'BAG','sc-online':'ONLINE BATTLE'};
  document.getElementById('back-label').textContent=L[id]||'もどる';
  document.getElementById('hdr-title').textContent=T[id]||'';
  document.getElementById('right-icon').setAttribute('data-lucide',id==='sc-dex'?'map':'book-open');
  icons();
}
/* メニュー系画面（手持ち/バッグ/図鑑）から戻る先の管理: 施設内(sc-loc)かフィールドか */
let menuReturnTo=null,locScreenMode='all';
function noteMenuReturn(){if(curScreen==='sc-loc')menuReturnTo='loc';else if(curScreen!=='sc-party'&&curScreen!=='sc-bag'&&curScreen!=='sc-dex')menuReturnTo='field'}
function backFromMenu(){
  if(menuReturnTo==='loc'){const loc=LOCS.find(l=>l.id===curLocId)||LOCS.find(l=>l.id===G.currentLoc);if(loc){showScreen('sc-loc');renderLocScreen(loc,locScreenMode);return}}
  enterFieldStay();
}
function headerBack(){
  if(curScreen==='sc-title'||curScreen==='sc-battle')return;
  if(curScreen==='sc-field'){showParty();return}
  if(curScreen==='sc-intro'){showScreen('sc-title');return}
  if(curScreen==='sc-online'){ovLeaveToTitle();return}
  if(curScreen==='sc-loc'){enterFieldStay();return}
  backFromMenu();
}
function headerRight(){
  if(curScreen==='sc-dex'){backFromMenu();return}
  noteMenuReturn();showScreen('sc-dex');renderDex();
}
function showParty(){noteMenuReturn();showScreen('sc-party');renderParty()}
function showBag(){noteMenuReturn();showScreen('sc-bag');renderBag()}

/* ===== ワールド入場ヘルパー（ワールド選択画面は廃止し、全てフィールドが拠点） ===== */
function validLocId(id){return LOCS.some(l=>l.id===id)?id:'masara'}
/* セーブ読み込み時: 保存された現在地が有効ならそのまま、無効なら開始の町へ安全に戻す */
function enterWorld(){
  window.PWPlays?.start('rpg');
  G.currentLoc=validLocId(G.currentLoc);
  G.flags['visited_'+G.currentLoc]=true;
  openField(G.currentLoc,'load');
  checkStoryTriggers(G.currentLoc);
}
/* バトルやメニューからフィールドへ戻る（同じ場所なら位置を保持） */
function enterFieldStay(){
  const id=validLocId(G.currentLoc);G.currentLoc=id;
  if(FLD&&FLD.loc&&FLD.loc.id===id){showScreen('sc-field');renderField();startAmbient(FLD.loc)}
  else openField(id,'load');
}
/* バトル終了後の復帰先: 施設内バトルは施設へ、それ以外はフィールドへ */
function backToWorld(){
  checkAch();
  if(typeof BT!=='undefined'&&BT&&BT.returnTo==='loc'&&BT.loc){curLocId=BT.loc.id;showScreen('sc-loc');renderLocScreen(BT.loc,BT.locMode||'all');return}
  if(typeof BT!=='undefined'&&BT&&BT.loc)G.currentLoc=BT.loc.id; /* バトルが起きた場所へ確実に戻す */
  enterFieldStay();
}

// TITLE
function startNew(){
  window.PWPlays?.start('rpg');
  G={playerName:'ゆうしゃ',starterSp:'A',currentLoc:'masara',party:[],box:[],orbs:5,goodOrbs:0,superOrbs:0,items:{},money:1000,badges:[],defeatedTrainers:[],e4Progress:0,flags:{},seen:[],caught:[]};
  showScreen('sc-intro');
  document.getElementById('intro-s1').classList.remove('hidden');
  document.getElementById('intro-s2').classList.add('hidden');
  document.getElementById('name-in').value='';
}
function contGame(){if(loadSave()){enterWorld()}}
/* ===== セーブスロット選択 ===== */
let slotMode='load',slotConfirm=-1,slotConfirmTimer=null,delConfirm=-1,delTimer=null;
function openSlots(mode){
  slotMode=mode;slotConfirm=-1;delConfirm=-1;
  document.getElementById('title-menu').classList.add('hidden');
  document.getElementById('slot-panel').classList.remove('hidden');
  document.getElementById('slot-title').textContent=mode==='new'?'どのスロットで はじめますか？':'どのスロットから つづけますか？';
  renderSlots();sfx('select');
}
function closeSlots(){document.getElementById('slot-panel').classList.add('hidden');document.getElementById('title-menu').classList.remove('hidden');slotConfirm=-1;refreshContBtn();sfx('cancel')}
function closeSlotsSilent(){document.getElementById('slot-panel').classList.add('hidden');document.getElementById('title-menu').classList.remove('hidden')}
function renderSlots(){
  const list=document.getElementById('slot-list');if(!list)return;list.innerHTML='';
  SLOT_KEYS.forEach((k,i)=>{
    const d=slotData(i);
    const card=document.createElement('button');
    card.className='slot-card'+(d?'':' empty')+((slotMode==='new'&&slotConfirm===i)?' confirm':'');
    if(d){
      const badgeN=(d.badges||[]).length;
      const lead=d.party&&d.party[0]&&M[d.party[0].sp]?M[d.party[0].sp]:null;
      const leadLv=d.party&&d.party[0]&&d.party[0].lv?d.party[0].lv:null;
      card.innerHTML=`<div class="flex items-center gap-3">
        ${lead?`<div style="width:44px;height:44px;flex-shrink:0;background:${lead.bg};border-radius:10px;display:flex;align-items:center;justify-content:center"><svg width="38" height="38" viewBox="0 0 200 200">${lead.draw()}</svg></div>`:'<div style="font-size:24px">🎒</div>'}
        <div class="flex-1 min-w-0">
          <div class="font-black text-sm">スロット${i+1} · ${d.playerName||'ゆうしゃ'}</div>
          <div class="text-xs mt-0.5" style="color:#a9d6ff">バッジ ${badgeN}/5 · 先頭 Lv.${leadLv==null?'―':leadLv} · 仲間 ${(d.party||[]).length+(d.box||[]).length}匹 · ¥${(d.money||0).toLocaleString()}</div>
          ${slotMode==='load'?'<div class="text-xs font-black mt-1" style="color:#7dd87d">▶ タップで つづきから再開</div>':''}
          ${slotMode==='new'&&slotConfirm===i?'<div class="text-xs font-black mt-1" style="color:#ff8a96">⚠️ もう一度押すと確認ダイアログが出ます（OKした時だけ このデータを消して新規開始）</div>':''}
        </div>
        ${slotMode==='load'?`<span class="text-xs px-2 py-1 rounded-lg" style="background:rgba(255,80,90,.15);border:1px solid rgba(255,80,90,.4);color:#ff9aa5;flex-shrink:0" data-del="${i}">消す</span>`:''}
      </div>`;
    } else {
      card.innerHTML=`<div class="font-black text-sm">スロット${i+1}</div><div class="text-xs mt-0.5" style="color:#b7c9de">データなし${slotMode==='new'?'（ここに新規作成）':''}</div>`;
    }
    card.onclick=(ev)=>{
      if(ev.target&&ev.target.dataset&&ev.target.dataset.del!=null){deleteSlot(i);return}
      slotClicked(i,!!d);
    };
    list.appendChild(card);
  });
}
function slotClicked(i,hasData){
  if(slotMode==='load'){
    if(!hasData){showToast('データがないよ');sfx('cancel');return}
    if(loadSave(i)){sfx('select');closeSlotsSilent();enterWorld()}
    return;
  }
  if(hasData&&slotConfirm!==i){
    slotConfirm=i;renderSlots();sfx('cancel');
    clearTimeout(slotConfirmTimer);slotConfirmTimer=setTimeout(()=>{slotConfirm=-1;renderSlots()},6000);
    return;
  }
  if(hasData){
    /* 誤上書き防止: 2回目のタップでも即確定せず、必ず確認ダイアログを挟む。
       連打や誤タップだけでは上書きされず、キャンセルすればセーブは保持される */
    clearTimeout(slotConfirmTimer);
    const d=slotData(i);
    const lv=d&&d.party&&d.party[0]&&d.party[0].lv?d.party[0].lv:'―';
    const ok=window.confirm(`スロット${i+1}には既にセーブがあります。\n${d?(d.playerName||'ゆうしゃ')+' / 先頭 Lv.'+lv+' / バッジ '+((d.badges||[]).length)+'/5':''}\n\nこのデータを消して はじめから始めますか？\n（取り消せません）`);
    slotConfirm=-1;
    if(!ok){renderSlots();sfx('cancel');return}
  }
  slotConfirm=-1;curSlot=i;closeSlotsSilent();startNew();
}
function deleteSlot(i){
  if(delConfirm!==i){delConfirm=i;showToast(`スロット${i+1}を消す？\nもう一度「消す」を押して確定`);sfx('cancel');clearTimeout(delTimer);delTimer=setTimeout(()=>{delConfirm=-1},3200);return}
  delConfirm=-1;try{localStorage.removeItem(SLOT_KEYS[i])}catch(e){}
  sfx('select');renderSlots();refreshContBtn();
}
function refreshContBtn(){const b=document.getElementById('btn-cont');if(b)b.classList.toggle('hidden',!hasSave())}
let chosenStarter=null;

function makeSecretLegend(){
  const mon = makeMon('AAA', 99);
  mon.nick = '神';
  mon.lv = 99;
  mon.exp = expForLv(99);
  mon.hp = mon.maxHp = 9999;
  mon.atk = 9999;
  mon.def = 9999;
  mon.spd = 9999;
  mon.moves = mon.moves.map(mv => ({ ...mv, pp: 99, maxPp: 99 }));
  return mon;
}

function goStep2(){
  const n=document.getElementById('name-in').value.trim();G.playerName=n||'ゆうしゃ';
  document.getElementById('intro-s1').classList.add('hidden');
  document.getElementById('intro-s2').classList.remove('hidden');
  chosenStarter=null;
  const cb=document.getElementById('btn-confirm');if(cb)cb.classList.add('opacity-40');
  const gd=document.getElementById('starter-guide');if(gd)gd.textContent='まず相棒を1匹選んでね';
  const el=document.getElementById('starter-list');el.innerHTML='';
  ['A','B','C'].forEach(sp=>{
    const d=M[sp];const tc=tcol(d.type);
    const div=document.createElement('div');div.className='starter-card p-4 flex items-center gap-4 shadow-sm';
    div.onclick=()=>{
      chosenStarter=sp;
      document.querySelectorAll('.starter-card').forEach(c=>c.classList.remove('sel'));
      div.classList.add('sel');
      const b=document.getElementById('btn-confirm');b.classList.remove('opacity-40','pointer-events-none');
      const g=document.getElementById('starter-guide');if(g)g.textContent=d.name+'を選んだよ。「この子を選ぶ！」で決定';
    };
    div.innerHTML=`<div style="width:68px;height:68px;flex-shrink:0;background:${d.bg};border-radius:14px;overflow:hidden;display:flex;align-items:center;justify-content:center"><svg width="60" height="60" viewBox="0 0 200 200">${d.draw()}</svg></div>
    <div class="flex-1 min-w-0">
      <div class="flex items-center gap-2 mb-1"><span class="font-black text-sm text-white">${d.name}</span><span class="tbadge" style="background:${tc.bg};color:${tc.t}">${d.type.toUpperCase()}</span></div>
      <div class="text-xs mb-2" style="color:#6af">${d.desc}</div>
      <div class="flex gap-3"><span class="sl">HP ${d.base.hp}</span><span class="sl">ATK ${d.base.atk}</span><span class="sl">SPD ${d.base.spd}</span></div>
    </div>`;
    el.appendChild(div);
  });
}
function confirmStarter(){
  if(!chosenStarter){
    const g=document.getElementById('starter-guide');
    if(g)g.textContent='⚠️ まだ相棒が選ばれていないよ。上の3匹から1匹タップしてね';
    showToast('まず相棒を1匹選んでね');sfx('cancel');return;
  }

  const n = (G.playerName || '').trim();
  if(n === 'たいち'){
    G.playerName = n;
    G.starterSp = 'AAA';
    G.party = [makeSecretLegend()];
    addSeen('AAA');
    addCaught('AAA');
    G.currentLoc='masara';
    save();
    openField('masara','load');
    showToast('伝説のモンスターが\n仲間になった！👑');
    return;
  }

  G.starterSp = chosenStarter;
  const mon = makeMon(chosenStarter, 5);
  G.party = [mon];
  addSeen(chosenStarter);
  addCaught(chosenStarter);
  G.currentLoc='masara';
  save();
  startIntroEvent();
}

// WORLD MAP
function renderWorldMap(){
  checkAch();
  document.getElementById('map-name').textContent=G.playerName;
  document.getElementById('map-party').textContent=`${G.party.filter(alive).length}/${G.party.length}`;
  document.getElementById('map-money').textContent=`¥${(G.money||0).toLocaleString()}`;
  const ALL_BADGES=['water_badge','thunder_badge','leaf_badge','shadow_badge','flame_badge'];
  const row=document.getElementById('badge-row');row.innerHTML='';
  ALL_BADGES.forEach(b=>{
    const loc=LOCS.find(l=>l.gymBadge&&l.gymBadge.id===b);
    const earned=G.badges.includes(b);
    const span=document.createElement('div');
    span.className='badge-icon'+(earned?' earned':'');
    span.textContent=loc?loc.gymBadge.emoji:'·';
    span.title=loc?loc.gymBadge.name:'';
    row.appendChild(span);
  });
  const container=document.getElementById('map-nodes');container.innerHTML='';
  const mapEl=document.getElementById('world-map');
  const mapW=mapEl.offsetWidth||360;const mapH=mapEl.offsetHeight||500;
  const sx=mapW/360;const sy=mapH/500;
  LOCS.forEach(loc=>{
    const unlocked=isLocUnlocked(loc);const isCurrent=G.currentLoc===loc.id;
    const node=document.createElement('div');node.className='map-node';
    node.style.left=(loc.mapPos.x*sx)+'px';node.style.top=(loc.mapPos.y*sy)+'px';
    const icon=document.createElement('div');
    icon.className='map-node-icon'+(isCurrent?' current':'')+(unlocked?'':' locked');
    if(isCurrent)icon.classList.add('current-loc');
    const gymDone=loc.trainers&&loc.trainers.filter(t=>t.badge).every(t=>G.defeatedTrainers.includes(t.id));
    icon.textContent=(gymDone&&loc.gymBadge)?'✅':loc.emoji;
    const label=document.createElement('div');
    label.className='map-node-label'+(isCurrent?' current':'');
    label.textContent=loc.name;
    node.appendChild(icon);node.appendChild(label);
    if(unlocked){node.style.cursor='pointer';node.onclick=()=>clickMapNode(loc.id)}
    container.appendChild(node);
  });
  let av=document.getElementById('map-avatar');
  if(!av){av=document.createElement('div');av.id='map-avatar';av.innerHTML='<span class="av">🧑</span>';mapEl.appendChild(av)}
  const curLoc=LOCS.find(l=>l.id===G.currentLoc);
  if(curLoc){av.style.left=(curLoc.mapPos.x*sx)+'px';av.style.top=(curLoc.mapPos.y*sy)+'px'}
  icons();
}
function isLocUnlocked(loc){
  if(loc.alwaysUnlocked||loc.id==='masara'||loc.id==='route1')return true;
  if(loc.requireBadges)return loc.requireBadges.every(b=>G.badges.includes(b));
  if(loc.adj)return loc.adj.some(a=>G.flags['visited_'+a]||a===G.currentLoc)||G.flags['visited_'+loc.id];
  return G.flags['visited_'+loc.id]||false;
}
let mapTraveling=false;
function clickMapNode(locId){
  const loc=LOCS.find(l=>l.id===locId);if(!loc)return;
  if(!isLocUnlocked(loc)){showToast('まだここには行けない！');sfx('cancel');return}
  if(mapTraveling)return;
  if(locId!==G.currentLoc){
    const from=LOCS.find(l=>l.id===G.currentLoc);
    const av=document.getElementById('map-avatar');
    const arrive=()=>{
      G.currentLoc=locId;G.flags['visited_'+locId]=true;save();renderWorldMap();
      showToast(`${loc.name}に\n到着した！`);sfx('select');
      setTimeout(()=>openLocationScreen(locId),600);
      mapTraveling=false;
    };
    if(av&&from){
      mapTraveling=true;sfx('select');
      const mapEl=document.getElementById('world-map');
      const sx=(mapEl.offsetWidth||360)/360,sy=(mapEl.offsetHeight||500)/500;
      const x0=from.mapPos.x*sx,y0=from.mapPos.y*sy,x1=loc.mapPos.x*sx,y1=loc.mapPos.y*sy;
      const t0=performance.now(),dur=560;
      const step=(now)=>{
        const t=Math.min(1,(now-t0)/dur),e=1-Math.pow(1-t,3);
        av.style.left=(x0+(x1-x0)*e)+'px';
        av.style.top=(y0+(y1-y0)*e-Math.sin(t*Math.PI)*14)+'px';
        if(t<1)requestAnimationFrame(step);else arrive();
      };
      requestAnimationFrame(step);
    } else arrive();
  } else {openLocationScreen(locId)}
}
function openLocationScreen(locId){
  const loc=LOCS.find(l=>l.id===locId);if(!loc)return;
  if(loc.heal&&!loc.wild.length&&!loc.trainers&&!loc.eliteFour){
    healParty();sfx('healCenter');showToast('モンスターセンターで\n全員かいふくした！💚');return;
  }
  curLocId=locId;showScreen('sc-loc');renderLocScreen(loc);
}
function renderLocScreen(loc,mode){
  mode=mode||'all';locScreenMode=mode;
  document.getElementById('loc-header').innerHTML=`<div class="flex items-center gap-3"><div class="text-4xl">${loc.emoji}</div><div class="flex-1"><div class="font-black text-base text-white">${loc.name}</div><div class="text-xs leading-relaxed mt-1" style="color:#6af">${mode==='gym'?'ジムの中。トレーナーたちに挑戦しよう！':mode==='league'?'ライズリーグ。四傑とチャンピオンが待っている。':loc.desc}</div></div></div>`;
  const actions=document.getElementById('loc-actions');actions.innerHTML='';
  // heal
  if(loc.heal&&mode==='all'){
    const b=document.createElement('div');b.className='loc-enter';
    b.innerHTML=`<div class="flex items-center gap-3"><div class="text-2xl">💚</div><div><div class="font-black text-sm text-white">モンスターセンター</div><div class="text-xs" style="color:#6af">モンスターを全員かいふくする</div></div></div>`;
    b.onclick=()=>{healParty();sfx('healCenter');showToast('全員かいふくした！💚')};
    actions.appendChild(b);
  }
  // shop
  if(loc.shop&&SHOP_STOCKS[loc.shop]&&mode==='all'){
    const b=document.createElement('div');b.className='loc-enter';
    b.innerHTML=`<div class="flex items-center gap-3"><div class="text-2xl">🛒</div><div><div class="font-black text-sm text-white">モンスターマート</div><div class="text-xs" style="color:#6af">どうぐを買う</div></div></div>`;
    b.onclick=()=>openShop(loc.shop);
    actions.appendChild(b);
  }
  // wild → フィールド探索（タイルマップ）
  if(loc.wild&&loc.wild.length&&mode==='all'){
    const b=document.createElement('div');b.className='loc-enter';
    b.innerHTML=`<div class="flex items-center gap-3"><div class="text-2xl">🗺️</div><div class="flex-1"><div class="font-black text-sm text-white">フィールドを探索する</div><div class="text-xs" style="color:#6af">${loc.wild.map(w=>M[w.sp]?.name||'?').join(' · ')}${loc.wildWater?' · 水辺にも何かいる':''}</div></div><i data-lucide="chevron-right" class="w-4 h-4 ml-auto" style="color:#4aaeff"></i></div>`;
    b.onclick=()=>openField(loc.id);
    actions.appendChild(b);
  }
  // elite four
  if(loc.eliteFour&&mode!=='gym'){
    const req=loc.requireBadges||[];const hasAll=req.every(b=>G.badges.includes(b));
    const prog=G.e4Progress||0;
    const b=document.createElement('div');b.className='loc-enter';
    if(!hasAll){b.style.opacity='.4';b.style.pointerEvents='none'}
    b.innerHTML=`<div class="flex items-center gap-3"><div class="text-2xl">👑</div><div class="flex-1"><div class="font-black text-sm text-white">${prog>0?`四傑に挑戦中（${prog}/4突破）`:'四傑への挑戦'}</div><div class="text-xs" style="color:${hasAll?'#6af':'#f88'}">${hasAll?'全バッジ所持！':'バッジが足りない…'}</div></div><i data-lucide="chevron-right" class="w-4 h-4 ml-auto" style="color:#4aaeff"></i></div>`;
    b.onclick=()=>startE4Sequence();
    actions.appendChild(b);
  }
  icons();
  // trainers
  const ta=document.getElementById('loc-trainers');ta.innerHTML='';
  const trainers=mode==='league'?[]:getTrainersForLoc(loc);
  if(trainers&&trainers.length){
    const lbl=document.createElement('div');lbl.className='sl mb-2 mt-1';lbl.style.color='#4aaeff';
    lbl.textContent=loc.type==='gym'?'ジムトレーナー':'トレーナー';ta.appendChild(lbl);
    trainers.forEach(tr=>{
      const done=G.defeatedTrainers.includes(tr.id);
      const div=document.createElement('div');div.className='loc-enter '+(done?'opacity-40':'');
      const roleLbl=tr.role==='gymleader'?'ジムリーダー':tr.role==='rival'?'ライバル':'トレーナー';
      div.innerHTML=`<div class="flex items-center gap-3"><div class="text-2xl">${tr.emoji}</div><div class="flex-1">
        <div class="flex items-center gap-2 mb-0.5"><span class="font-black text-sm text-white">${tr.name}</span>
        ${done?'<span class="tbadge" style="background:#22c55e;color:#fff">✓ クリア</span>':tr.role==='gymleader'?'<span class="tbadge" style="background:#ef4444;color:#fff">GYM LEADER</span>':tr.role==='rival'?'<span class="tbadge" style="background:#f59e0b;color:#000">RIVAL</span>':''}
        </div>
        ${!done?`<div class="text-xs" style="color:#6af">"${tr.pre.substring(0,36)}…"</div>`:''}
      </div>${!done?`<i data-lucide="chevron-right" class="w-4 h-4 ml-auto" style="color:#4aaeff"></i>`:''}</div>`;
      if(!done)div.onclick=()=>showDialog(tr.emoji,tr.name,tr.pre,'バトル開始！',()=>startTrainerBattle(loc,tr));
      ta.appendChild(div);
    });
    icons();
  }
  document.querySelectorAll('#sc-loc .loc-enter').forEach((el,i)=>{el.style.animation=`slide-up .32s ${Math.min(i*0.07,0.5)}s ease both`});
}
function getTrainersForLoc(loc){
  if(!loc.trainers)return[];
  return loc.trainers.map(tr=>tr.partyFn?{...tr,party:tr.partyFn(G.starterSp)}:tr);
}
// BATTLE SETUP
function startTrainerBattle(loc,tr){
  const enemies=tr.party.map(p=>makeMon(p.sp,p.lv));
  const player=getFirstAlive(G.party);
  if(!player){showToast('手持ちが全員ひんし！');return}
  BT={type:'trainer',loc,tr,enemies,enemyIdx:0,playerIdx:G.party.indexOf(player),enemy:enemies[0],player,isWild:false,caught:false,returnTo:curScreen==='sc-loc'?'loc':'field',locMode:locScreenMode};
  enemies.forEach(m=>addSeen(m.sp));
  showScreen('sc-battle');
  document.getElementById('btn-catch').style.display='none';
  renderBattle();battleEnter();setMsg(`${tr.name}が\n勝負を仕掛けてきた！`);
  disableMenu(true);setTimeout(()=>disableMenu(false),900);
}
function spawnWild(loc,table){
  table=table||loc.wild;
  const player=getFirstAlive(G.party);
  if(!player){showToast('手持ちが全員ひんし！');healParty();showToast('モンスターセンターへ！');return}
  const total=table.reduce((s,w)=>s+w.r,0);let rnd=Math.random()*total;let pick=table[0];
  for(const w of table){rnd-=w.r;if(rnd<=0){pick=w;break}}
  const lv=pick.mn+Math.floor(Math.random()*(pick.mx-pick.mn+1));
  const enemy=makeMon(pick.sp,lv);addSeen(pick.sp);
  /* 野生戦のテンポ調整（野生のみ・トレーナー/ライバル/ボス戦は不変）:
     HP式 scaleStat はレベルに対して超線形に伸びるのに与ダメ式は線形なため、
     野生戦が平均16ターン超まで間延びしていた（実測）。野生の最大HPだけを
     レベル連動で圧縮し、適正帯で数ターン決着に寄せる。攻撃・防御・素早さと
     経験値（レベル基準）は不変。捕獲率は残HP割合ベースなので影響しない。 */
  const wildHpMul=Math.max(.38,.58-.004*lv);
  enemy.maxHp=Math.max(1,Math.floor(enemy.maxHp*wildHpMul));enemy.hp=enemy.maxHp;
  BT={type:'wild',loc,enemy,player,playerIdx:G.party.indexOf(player),isWild:true,caught:false,returnTo:'field'};
  showScreen('sc-battle');
  const btn=document.getElementById('btn-catch');btn.style.display='flex';
  document.getElementById('orb-label').textContent=`オーブ(${getTotalBalls()})`;
  renderBattle();battleEnter();setMsg(`やせいの ${M[pick.sp].name}が\n あらわれた！`);
  disableMenu(true);setTimeout(()=>disableMenu(false),900);
}
/* ============ フィールド探索（タイルマップ） ============ */
const FIELD_W=12,FIELD_H=9;
let FLD=null,ambientTimer=null;
const FIELD_SPOTS={
  route1:{sign:'ハルカゼ町 ← · → ミナモシティ\n草むらでは野生のモンスターが飛び出してくるよ！',npcs:[{emoji:'👧',name:'通りすがりの子',msg:'「モンスターを弱らせてからオーブを投げると捕まえやすいんだって！状態異常にするともっと確実だよ。」'}]},
  hanada:{sign:'ミナモシティの湖\n水辺では水タイプが、草むらでは別の顔ぶれが現れる。',npcs:[{emoji:'🎣',name:'釣り人',msg:'「湖の奥には進化した水モンスターがいるらしい。油断するとやられるぞ。」'}]},
  iwayard:{sign:'岩山の洞窟\n暗い場所では足元に気をつけて。',npcs:[{emoji:'🧗',name:'ハイカー',msg:'「洞窟のモンスターは手強い。回復してから進むのがコツだ。」'}]},
  kuchiba:{sign:'イナズマシティ港\n海辺の水面が時々光る…？',npcs:[{emoji:'👷',name:'作業員',msg:'「発電所の近くじゃ電気モンスターがよく出る。まひしたら まひなおし だな。」'}]},
  route3:{sign:'3番道路\n森の奥に進むほど強いモンスターがいる。',npcs:[{emoji:'🏕️',name:'キャンパー',msg:'「技はレベルで新しく覚えるよ。4つ埋まってたら入れ替えもできるんだ。」'}]},
  tamamushi:{sign:'ミドリハシティ\n花の香りがする穏やかな都市。',npcs:[{emoji:'👵',name:'おばあさん',msg:'「毒にされたら どくけし。慌てず道具を使うんじゃよ。」'}]},
  haunted:{sign:'幽霊タワー\n…なにか視線を感じる。',npcs:[{emoji:'🕯️',name:'守り人',msg:'「ここでは時々、混乱させる光が見える。ゴーストの仕業じゃ。」'}]},
  yamabuki:{sign:'ミヤコシティ\n大都会。影のジムがある。',npcs:[{emoji:'💼',name:'会社員',msg:'「忙しくて育成が…。あ、図鑑の完成率が上がると博士が喜ぶらしいですよ。」'}]},
  route4:{sign:'4番道路\n山岳地帯。空気が薄い。',npcs:[{emoji:'🏔️',name:'登山家',msg:'「炎タイプは草に強い。相性を知る者が勝つ。」'}]},
  glen:{sign:'ヒバナシティ\n火山の麓。地面が熱い。',npcs:[{emoji:'🌋',name:'研究員',msg:'「最終進化形は捕まえにくい。スーパーオーブの出番だ。」'}]},
  lastroad:{sign:'ラストロード\nこの先、オウカン高原。引き返すなら今のうち。',npcs:[{emoji:'🧙',name:'旅の老人',msg:'「四傑は強い。だが、タイプ相性と状態異常を使えば活路は開ける。」'}]},
};
function fldSeed(str){let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
function fldRng(seed){let a=seed;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
/* ワールド接続: LOCS の並び順（進行順）で前後が徒歩でつながる */
function locIndex(id){return LOCS.findIndex(l=>l.id===id)}
function locPrev(id){const i=locIndex(id);return i>0?LOCS[i-1]:null}
function locNext(id){const i=locIndex(id);return(i>=0&&i<LOCS.length-1)?LOCS[i+1]:null}
/* entry: 'fromSouth'=南の隣接マップから入場 / 'fromNorth'=北から / 'load'=読み込み・初期配置 */
function openField(locId,entry){
  const loc=LOCS.find(l=>l.id===locId);if(!loc)return;
  G.currentLoc=locId;
  buildField(loc,entry);
  showScreen('sc-field');
  document.getElementById('field-emoji').textContent=loc.emoji;
  document.getElementById('field-name').textContent=loc.name;
  const nx=locNext(loc.id),pv=locPrev(loc.id);
  const dirHint=[nx?`⬆北: ${nx.name}`:null,pv?`⬇南: ${pv.name}`:null].filter(Boolean).join('　');
  const encHint=loc.type==='cave'?'洞窟の床を歩くとモンスターが現れる':loc.type==='dungeon'?'塔の中を歩くとモンスターが現れる':(loc.wildWater?'草むらと水辺で顔ぶれが変わる':(loc.wild&&loc.wild.length?'草むらでモンスターが現れる':'建物や人の前で「調べる」を押してみよう'));
  document.getElementById('field-hint').textContent=(dirHint?dirHint+'　': '')+encHint;
  setFieldMsg('ドラッグやキーで移動。看板や人、建物の前で「調べる」を押してみよう。');
  renderField();
  startAmbient(loc);
  checkAch();
  checkStoryTriggers(locId);
}
function buildField(loc,entry){
  const rnd=fldRng(fldSeed(loc.id));
  const tiles=[];
  const isCave=loc.type==='cave'||loc.type==='dungeon';
  for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++){
    let t;const r=rnd();
    if(isCave){t=r<.14?'rock':'floor'}
    else if(loc.wildWater){t=(x>=8&&y<=3)?'water':(r<.42?'grass':(r<.52?'tree':'path'));if(t==='water'&&rnd()<.3)t='grass'}
    else{t=r<.45?'grass':(r<.55?'tree':(r<.62?'flower':'path'))}
    tiles.push(t);
  }
  const W=FIELD_W,H=FIELD_H;
  const set=(x,y,t)=>{if(x>=0&&y>=0&&x<W&&y<H)tiles[y*W+x]=t};
  const freeAt=(x,y)=>{const t=tiles[y*W+x];return['grass','path','flower','floor','water'].includes(t)};
  /* 中央の広場（スポーン周辺） */
  set(5,1,'path');set(6,1,'path');set(5,7,'path');set(6,7,'path');set(5,4,'path');set(6,4,'path');
  /* 出口タイル: 北端=次の場所 / 南端=前の場所 */
  const nx=locNext(loc.id),pv=locPrev(loc.id);
  const exits=[];
  if(nx){set(5,0,'exitN');set(6,0,'exitN');exits.push({to:nx.id,dir:'north',tiles:[[5,0],[6,0]]})}
  if(pv){set(5,H-1,'exitS');set(6,H-1,'exitS');exits.push({to:pv.id,dir:'south',tiles:[[5,H-1],[6,H-1]]})}
  /* 建物（町の施設）: 入口タイルの前で「調べる」と施設が開く */
  const bldgs=[];
  const bldgDefs=[];
  if(loc.id==='masara')bldgDefs.push({kind:'lab',emoji:'🔬',label:'ヒイラギ研究所',x:1,y:2});
  if(loc.heal)bldgDefs.push({kind:'center',emoji:'🏥',label:'モンスターセンター',x:3,y:2});
  if(loc.shop)bldgDefs.push({kind:'mart',emoji:'🛒',label:'モンスターマート',x:8,y:2});
  if(loc.gymBadge)bldgDefs.push({kind:'gym',emoji:'🏟️',label:loc.name+'ジム',x:10,y:2});
  if(loc.eliteFour)bldgDefs.push({kind:'league',emoji:'👑',label:'ライズリーグ',x:10,y:2});
  bldgDefs.forEach(b=>{
    let{x,y}=b;
    if(!freeAt(x,y)){const alt=[[1,2],[3,2],[8,2],[10,2],[2,3],[9,3],[1,3],[10,3]].find(([ax,ay])=>freeAt(ax,ay));if(alt){x=alt[0];y=alt[1]}}
    set(x,y,'bldg');bldgs.push({...b,x,y});
  });
  /* 看板 */
  const spots=FIELD_SPOTS[loc.id]||{};
  const signPos={x:4,y:7};
  if(!freeAt(signPos.x,signPos.y))set(signPos.x,signPos.y,'sign');else set(signPos.x,signPos.y,'sign');
  const dirMsg=[nx?`⬆ 北は ${nx.name}`:null,pv?`⬇ 南は ${pv.name}`:null].filter(Boolean).join('\n');
  const signMsg=[spots.sign,dirMsg].filter(Boolean).join('\n');
  /* NPC 配置（空きマスを探して置く） */
  const npcs=[];
  const cand=[[2,1],[9,1],[3,3],[8,3],[2,4],[9,4],[4,5],[7,5],[1,5],[10,4],[4,3],[7,3]];
  const placeNpc=(data)=>{
    const c=cand.find(([cx,cy])=>freeAt(cx,cy)&&!npcs.some(n=>n.x===cx&&n.y===cy));
    if(!c)return null;
    set(c[0],c[1],'npc');
    const n={...data,x:c[0],y:c[1]};npcs.push(n);return n;
  };
  (spots.npcs||[]).forEach(n=>placeNpc({emoji:n.emoji,name:n.name,msg:n.msg}));
  /* フィールド上のトレーナー（ジム所属とライバルは除く: ジムは建物内、ライバルはイベント） */
  if(!loc.gymBadge&&loc.trainers){
    getTrainersForLoc(loc).filter(tr=>tr.role!=='rival').forEach(tr=>placeNpc({emoji:tr.emoji,name:tr.name,trainer:tr}));
  }
  /* ストーリーNPC */
  if(loc.id==='haunted'&&!G.flags.story_v1_done)placeNpc({emoji:'🕶️',name:'あやしい男',story:'v1'});
  if(loc.id==='yamabuki'&&!G.flags.story_v2_done)placeNpc({emoji:'🎩',name:'あやしい紳士',story:'v2'});
  if(loc.id==='lastroad'&&!G.flags.story_v3_done)placeNpc({emoji:'😈',name:'黒ずくめの男',story:'v3'});
  if(loc.id==='lastroad'&&G.flags.story_v3_done&&!G.flags.story_legend_done)placeNpc({emoji:'✨',name:'セレスティア',story:'legend'});
  /* スポーン位置 */
  let px=5,py=7;
  if(entry==='fromNorth'){px=5;py=1}
  else if(entry==='fromSouth'){px=5;py=7}
  else{px=5;py=7}
  if(!['path','grass','flower','floor','water'].includes(tiles[py*W+px])){py=4;px=5}
  /* 向き（調べる判定の優先方向）: 入場経路から初期化する。南から入場（北へ進んできた）→北向き、
     北から入場→南向き、読み込み・初期配置→南向き。従来は向きの概念が無く fieldAction が
     北→南→西→東の固定順で最初に当たった対象を開いていたため、施設が2つ隣接するマス
     （例: マートとジムに挟まれた (9,2)）では意図と違う施設が開き、回り込む必要があった */
  FLD={loc,tiles,px,py,npcs,bldgs,exits,sign:signMsg?{...signPos,msg:signMsg}:null,steps:0,dir:entry==='fromSouth'?[0,-1]:[0,1]};
}
function tileAt(x,y){if(!FLD||x<0||y<0||x>=FIELD_W||y>=FIELD_H)return'rock';return FLD.tiles[y*FIELD_W+x]}
function renderField(){
  const g=document.getElementById('field-grid');if(!g||!FLD)return;
  const deco={grass:['🌿','🌱','🌿','🍃'],water:['💧','🌊','💧','〰️'],floor:['·',' ','🪨','·'],path:[' ','👣',' ',' '],flower:['🌸','🌼',' ','🌷'],tree:['🌲'],rock:['🪨'],sign:['🪧'],npc:[''],bldg:[''],exitN:['⬆'],exitS:['⬇']};
  const bg={grass:'#2d5a27',water:'#14497a',floor:'#37304a',path:'#4a3b28',flower:'#356b2f',tree:'#1e4020',rock:'#3d3d4d',sign:'#54432a',npc:'#2a3d52',bldg:'#5a4632',exitN:'#27506b',exitS:'#27506b'};
  let html='';
  for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++){
    const t=FLD.tiles[y*FIELD_W+x];
    let content='',cls='';
    if(FLD.px===x&&FLD.py===y)content='<span class="fld-player">🧑</span>';
    else if(t==='npc'){const n=FLD.npcs.find(n=>n.x===x&&n.y===y);content=n?n.emoji:'👤'}
    else if(t==='bldg'){const b=FLD.bldgs.find(b=>b.x===x&&b.y===y);content=b?`<span class="fld-bldg">${b.emoji}</span>`:''}
    else{const arr=deco[t]||[''];content=arr[(x*7+y*13)%arr.length]||''}
    if(t==='exitN')cls=' fld-exit-n';else if(t==='exitS')cls=' fld-exit-s';
    html+=`<div class="fld-tile${cls}" style="background:${bg[t]||'#333'}">${content}</div>`;
  }
  g.innerHTML=html;
}
function setFieldMsg(t){const el=document.getElementById('field-msg');if(el)el.textContent=t}
/* 出口タイルに乗ると隣接マップへ徒歩で遷移する */
function fieldExitTo(destId,entry){
  const dest=LOCS.find(l=>l.id===destId);if(!dest)return;
  stopAmbient();
  G.currentLoc=destId;G.flags['visited_'+destId]=true;save();
  sfx('select');
  openField(destId,entry);
  setFieldMsg(`${dest.name}に やってきた！`);
  checkStoryTriggers(destId);
}
function fieldMove(dx,dy){
  if(!FLD||curScreen!=='sc-field')return;
  FLD.dir=[dx,dy]; /* 移動できなくても「そちらを向く」: 壁・施設・人にぶつかる入力で向きが変わる */
  const nx=FLD.px+dx,ny=FLD.py+dy;
  const t=tileAt(nx,ny);
  if(t==='tree'||t==='rock'||t==='npc'||t==='sign'||t==='bldg'){sfx('cancel');return}
  if(t==='exitN'||t==='exitS'){
    const ex=FLD.exits.find(e=>e.tiles.some(([tx,ty])=>tx===nx&&ty===ny));
    if(ex){fieldExitTo(ex.to,ex.dir==='north'?'fromSouth':'fromNorth');return}
    return;
  }
  const ox=FLD.px,oy=FLD.py;
  FLD.px=nx;FLD.py=ny;FLD.steps++;
  sfx('select');
  renderField();
  fldDust(ox,oy);
  const encT=t==='grass'?'grass':t==='water'?'water':t==='floor'?'floor':null;
  if(encT&&Math.random()<.13){
    const table=encT==='water'?(FLD.loc.wildWater||FLD.loc.wild):FLD.loc.wild;
    if(table&&table.length){stopAmbient();setTimeout(()=>spawnWild(FLD.loc,table),250)}
  }
}
// The prompt and action must resolve the same tile, including corners where
// two people or buildings are within reach. Prefer the player's facing.
function fieldTarget(){
  if(!FLD)return null;
  for(const [dx,dy] of [FLD.dir||[0,-1],[0,-1],[0,1],[-1,0],[1,0]]){
    const x=FLD.px+dx,y=FLD.py+dy,type=tileAt(x,y);
    const subject=type==='sign'?FLD.sign:
      type==='bldg'?FLD.bldgs.find(b=>b.x===x&&b.y===y):
      type==='npc'?FLD.npcs.find(n=>n.x===x&&n.y===y):null;
    if(subject)return {type,subject,x,y};
  }
  return null;
}
function fieldAction(){
  if(!FLD)return;
  const target=fieldTarget();
  if(target){
    if(target.type==='sign')showDialog('🪧','看板',target.subject.msg,'とじる',null);
    else if(target.type==='bldg')buildingAction(target.subject);
    else npcAction(target.subject);
    return;
  }
  setFieldMsg('近くに調べるものはない。');
}
/* 建物（施設）に入る */
function buildingAction(b){
  const loc=FLD.loc;
  if(b.kind==='lab'){labAction();return}
  if(b.kind==='center'){healParty();sfx('healCenter');showToast('モンスターセンターで\n全員かいふくした！💚');return}
  if(b.kind==='mart'){openShop(loc.shop);return}
  if(b.kind==='gym'){curLocId=loc.id;locScreenMode='gym';showScreen('sc-loc');renderLocScreen(loc,'gym');return}
  if(b.kind==='league'){curLocId=loc.id;locScreenMode='league';showScreen('sc-loc');renderLocScreen(loc,'league');return}
}
/* フィールド上のNPCに話しかける */
function npcAction(n){
  const loc=FLD.loc;
  if(n.story){storyNpcAction(n.story);return}
  if(n.trainer){
    const tr=n.trainer;
    if(G.defeatedTrainers.includes(tr.id)){showDialog(tr.emoji,tr.name,tr.post,'とじる',null);return}
    showDialog(tr.emoji,tr.name,tr.pre,'バトル開始！',()=>startTrainerBattle(loc,tr));
    return;
  }
  showDialog(n.emoji,n.name,n.msg,'とじる',null);
}
/* 旧「フィールドを出る」互換: 現在地のフィールドへ戻る（拠点はフィールド自体） */
function exitField(){
  stopAmbient();
  enterFieldStay();
}
/* 簡易アンビエントBGM（WebAudioの短いアルペジオをループ） */
function startAmbient(loc){
  stopAmbient();
  if(!SETTINGS.sound)return;
  const base=(loc.type==='cave'||loc.type==='dungeon')?[196,233,262,233]:[262,330,392,330];
  let i=0;
  ambientTimer=setInterval(()=>{if(curScreen!=='sc-field'){stopAmbient();return}try{beep(base[i%base.length],.5,'sine',.014)}catch(e){}i++},620);
}
function stopAmbient(){if(ambientTimer){clearInterval(ambientTimer);ambientTimer=null}}
/* キー入力: 3Dフィールド有効時は連続移動（キー状態を3D側が読む）。
   3D未準備/非対応時は従来の1マス移動に落として進行だけは止めない */
window.__MR_KEYS={};
window.PWInput?.onReset(() => { window.__MR_KEYS={}; });
document.addEventListener('keydown',e=>{
  if (window.PWInput?.blocked(e)) return;
  if(curScreen!=='sc-field')return;
  const k=e.key;
  const dirMap={ArrowUp:[0,-1],w:[0,-1],ArrowDown:[0,1],s:[0,1],ArrowLeft:[-1,0],a:[-1,0],ArrowRight:[1,0],d:[1,0]};
  if(dirMap[k]){
    window.__MR_KEYS[k]=true;
    if(!(window.__MR3D&&window.__MR3D.fieldActive&&window.__MR3D.fieldActive()))fieldMove(dirMap[k][0],dirMap[k][1]);
    e.preventDefault();
  }
  else if(k==='Enter'||k===' '){fieldAction();e.preventDefault()}
});
document.addEventListener('keyup',e=>{window.__MR_KEYS[e.key]=false});
window.addEventListener('blur',()=>{window.__MR_KEYS={}});
/* ============ ストーリーイベント ============ */
/* 会話を数珠つなぎに表示するヘルパー（showDialog の cb チェーン） */
function dlgChain(steps,done){
  let i=0;
  const next=()=>{
    if(i>=steps.length){if(done)done();return}
    const s=steps[i++];
    showDialog(s.emoji,s.name,s.msg,s.btn||'つぎへ',next);
  };
  next();
}
function dlgOpen(){return !document.getElementById('ov-dlg').classList.contains('hidden')}
/* 導入: スターターを受け取った直後、研究所前での一連の会話 */
function startIntroEvent(){
  G.flags.story_intro=true;save();
  openField('masara','load');
  setTimeout(()=>{
    if(curScreen!=='sc-field'||dlgOpen())return;
    dlgChain([
      {emoji:'🔬',name:'ヒイラギ博士',msg:`「おお、その子を選んだか！目利きじゃな。${G.playerName} の最初のパートナー、大事に育ててやりなさい。」`,btn:'つぎへ'},
      {emoji:'🔬',name:'ヒイラギ博士',msg:'「この地方にはジムが5つある。各地のリーダーを倒してバッジを集め、オウカン高原のライズリーグで四傑とチャンピオンに挑むのじゃ。」',btn:'つぎへ'},
      {emoji:'🔬',name:'ヒイラギ博士',msg:'「そうじゃ、言い忘れておった。今朝、隣の家のリョウも別のモンスターを連れて旅立ったよ。あの子は負けず嫌いでな…1番道路できっと会うじゃろう。」',btn:'つぎへ'},
      {emoji:'🔬',name:'ヒイラギ博士',msg:'「困ったことがあれば、この研究所に来なさい。町の北の出口から1番道路に出られる。気をつけて、行ってらっしゃい！」',btn:'出発する！'},
    ],()=>{showToast('冒険のはじまり！🎒')});
  },450);
}
/* 研究所を調べたとき */
function labAction(){
  showDialog('🔬','ヒイラギ博士',`「やあ ${G.playerName}。バッジは ${G.badges.length} 個、図鑑は ${G.caught.length} 種類じゃな。うむ、順調じゃ。モンスターを弱らせてからオーブを投げると捕まえやすいぞ。困ったらいつでも来なさい。」`,'とじる',null);
}
/* ライバル・リョウの節目イベント（既存のライバルトレーナーをイベント化） */
function rivalEvent(trId){
  const loc=LOCS.find(l=>l.id===G.currentLoc);if(!loc)return;
  const tr=getTrainersForLoc(loc).find(t=>t.id===trId);if(!tr)return;
  setTimeout(()=>{
    if(curScreen!=='sc-field'||dlgOpen())return;
    showDialog(tr.emoji,'ライバルのリョウ',tr.pre,'バトル開始！',()=>startTrainerBattle(loc,tr));
  },500);
}
function checkStoryTriggers(locId){
  if(locId==='route1'&&!G.defeatedTrainers.includes('tr_ryo1')){rivalEvent('tr_ryo1');return}
  if(locId==='route3'&&G.badges.includes('thunder_badge')&&!G.defeatedTrainers.includes('tr_ryo2')){rivalEvent('tr_ryo2');return}
  if(locId==='lastroad'&&!G.defeatedTrainers.includes('tr_ryo3')){rivalEvent('tr_ryo3');return}
  if(locId==='haunted'&&G.badges.includes('leaf_badge')&&!G.flags.story_v1_done&&!G.flags.story_v1_intro){
    G.flags.story_v1_intro=true;save();
    setTimeout(()=>{
      if(curScreen!=='sc-field'||dlgOpen())return;
      showDialog('🕯️','守り人','「大変じゃ！タワーのモンスターが何者かに盗まれた！黒い服の男がまだこの中にいるはず…頼む、取り戻してくれ！」','わかった',null);
    },500);
  }
}
/* 敵対組織「ノクターン」 */
const NOCTURNE={
  v1:{id:'story_nocturne1',name:'ノクターン団員',emoji:'🕶️',role:'trainer',pre:'チッ、見つかったか！盗んだモンスターは返さない！力ずくで来るなら相手してやる！',post:'つ、強い…！モンスターは返すから許してくれ…！',rewardMoney:1200,rewardOrbs:2,rewardExp:800,party:[{sp:'C',lv:29},{sp:'CC',lv:27}]},
  v2:{id:'story_nocturne2',name:'ノクターン幹部 カゲロウ',emoji:'🎩',role:'trainer',pre:'フフ…ミヤコのマートを襲ったのは囮にすぎん。本命は別にあるのだ。ここで消えてもらおうか。',post:'幹部である私が負けるとは…だが、ボスの計画は止まらないぞ…',rewardMoney:3000,rewardOrbs:3,rewardExp:1600,party:[{sp:'CC',lv:33},{sp:'EL2',lv:32},{sp:'GR2',lv:34}]},
  v3:{id:'story_nocturne3',name:'ノクターンボス オブシディアン',emoji:'😈',role:'trainer',pre:'よくぞここまで来た。だが遅い！伝説のモンスター・セレスティアは我らノクターンがいただく！邪魔者は消す！',post:'バカな…私の野望が…！セレスティアよ、なぜ私に従わぬ…！',rewardMoney:8000,rewardOrbs:5,rewardExp:4000,party:[{sp:'BBB',lv:46},{sp:'CCA',lv:48},{sp:'BB',lv:44}]},
};
function storyNpcAction(kind){
  const loc=FLD?FLD.loc:null;if(!loc)return;
  if(kind==='legend'){
    if(G.flags.story_legend_done){showDialog('✨','セレスティア','（穏やかな光に包まれている…）','とじる',null);return}
    showDialog('✨','セレスティア','（伝説のモンスター・セレスティアが静かにこちらを見ている。戦いを望んでいるようだ…！）','バトル開始！',()=>startLegendBattle());
    return;
  }
  const tr=NOCTURNE[kind];if(!tr)return;
  const doneFlag='story_'+kind+'_done';
  if(G.flags[doneFlag]){showDialog(tr.emoji,tr.name,'「も、もう悪さはしない…」','とじる',null);return}
  showDialog(tr.emoji,tr.name,tr.pre,'バトル開始！',()=>startTrainerBattle(loc,tr));
}
/* トレーナー勝利後の後処理（ストーリー解決 or フィールド復帰） */
function afterTrainerWin(tr){
  if(tr.id==='story_nocturne1'){
    G.flags.story_v1_done=true;G.superOrbs=(G.superOrbs||0)+2;save();
    showDialog('🕯️','守り人','「ありがとう！盗まれたモンスターも無事に戻ったよ。礼にスーパーオーブを2つ進呈しよう。大事に使っておくれ。」','もどる',()=>backToWorld());
    return;
  }
  if(tr.id==='story_nocturne2'){
    G.flags.story_v2_done=true;save();
    showDialog('💼','マート店員','「助かりました！ノクターンという組織、最近あちこちでモンスターを盗んでいるらしいです。どうかお気をつけて…」','もどる',()=>backToWorld());
    return;
  }
  if(tr.id==='story_nocturne3'){
    G.flags.story_v3_done=true;save();
    FLD=null; /* 伝説モンスターが現れるようフィールドを再構築する */
    showDialog('✨','セレスティア','（ノクターンのボスが去った後、まばゆい光とともに伝説のモンスター・セレスティアが姿を現した！近づいて「調べる」と戦うことができる。）','もどる',()=>backToWorld());
    return;
  }
  backToWorld();
}
/* 伝説モンスター戦（捕獲可能） */
function startLegendBattle(){
  const loc=FLD?FLD.loc:LOCS.find(l=>l.id==='lastroad');
  const player=getFirstAlive(G.party);
  if(!player){showToast('手持ちが全員ひんし！');return}
  const enemy=makeMon('AAA',50);addSeen('AAA');
  BT={type:'wild',loc,enemy,player,playerIdx:G.party.indexOf(player),isWild:true,caught:false,legend:true,returnTo:'field'};
  showScreen('sc-battle');
  const btn=document.getElementById('btn-catch');btn.style.display='flex';
  document.getElementById('orb-label').textContent=`オーブ(${getTotalBalls()})`;
  renderBattle();battleEnter();setMsg(`でんせつの ${M['AAA'].name}が\n あらわれた！`);
  disableMenu(true);setTimeout(()=>disableMenu(false),900);
}
/* エンディング（チャンピオン撃破後・初回のみ） */
function showEnding(){
  G.flags.endingSeen=true;G.flags.champion=true;save();
  const hero=document.getElementById('ending-hero');if(hero)hero.textContent=G.playerName||'ゆうしゃ';
  const roll=document.getElementById('ending-roll');
  if(roll){roll.classList.remove('credits-roll');void roll.offsetWidth;roll.classList.add('credits-roll')}
  document.getElementById('ov-ending').classList.remove('hidden');document.getElementById('ov-ending').classList.add('flex');
  spawnConfettiEl('ending-stars');
  sfx('win');
}
function closeEnding(){
  document.getElementById('ov-ending').classList.add('hidden');document.getElementById('ov-ending').classList.remove('flex');
  backToWorld();
}
function startE4Sequence(){
  const prog=G.e4Progress||0;
  if(prog>=ELITE_FOUR.length){showToast('すでにチャンピオンを倒した！');return}
  const e4=ELITE_FOUR[prog];
  showDialog(e4.emoji,e4.name,e4.pre,'挑戦する！',()=>{
    const enemies=e4.party.map(p=>makeMon(p.sp,p.lv));
    const player=getFirstAlive(G.party);
    if(!player){showToast('手持ちが全員ひんし！');return}
    BT={type:'e4',e4,e4idx:prog,loc:LOCS.find(l=>l.id==='sekiei'),enemies,enemyIdx:0,playerIdx:G.party.indexOf(player),enemy:enemies[0],player,isWild:false,caught:false,returnTo:'loc',locMode:'league'};
    enemies.forEach(m=>addSeen(m.sp));
    showScreen('sc-battle');
    document.getElementById('btn-catch').style.display='none';
    renderBattle();battleEnter();setMsg(`${e4.name}が\n立ちはだかった！`);
    disableMenu(true);setTimeout(()=>disableMenu(false),900);
  });
}
// BATTLE RENDER
function renderBattle(){renderMon(BT.enemy,'e');renderMon(BT.player,'p');showMain()}
function setHpVisual(m,side){
  const pct=Math.max(0,Math.round(hpPct(m)*100));
  const hpb=document.getElementById(side+'-hpbar');if(hpb){hpb.style.width=pct+'%';hpb.className='hpbar '+hpCls(m)}
  const gh=document.getElementById(side+'-hpghost');if(gh)gh.style.width=pct+'%';
  if(side==='p'){const stage=document.getElementById('btl-stage');if(stage)stage.classList.toggle('lowhp',pct>0&&pct<=25)}
}
function renderMon(m,side){
  const d=M[m.sp];const tc=tcol(d.type);
  document.getElementById(side+'-name').textContent=mname(m);
  document.getElementById(side+'-lv').textContent=m.lv;
  const badge=document.getElementById(side+'-tbadge');badge.textContent=d.type.toUpperCase();badge.style.background=tc.bg;badge.style.color=tc.t;
  setHpVisual(m,side);
  document.getElementById(side+'-hptxt').textContent=`${m.hp} / ${m.maxHp}`;
  if(side==='p'){const xb=document.getElementById('p-xpbar');if(xb)xb.style.width=xpPct(m)+'%'}
  const st=document.getElementById(side+'-status');
  if(st){
    if(m.status==='sleep')st.innerHTML='<span style="color:#88aaff">💤 ねむり</span>';
    else if(m.status==='burn')st.innerHTML='<span style="color:#ff8844">🔥 やけど</span>';
    else if(m.status==='paralysis')st.innerHTML='<span style="color:#ffee00">⚡ まひ</span>';
    else if(m.status==='poison')st.innerHTML='<span style="color:#c084fc">☠️ どく</span>';
    else st.textContent='';
    if((m.conf||0)>0)st.innerHTML+=' <span style="color:#f0abfc">🌀 こんらん</span>';
  }
  document.getElementById(side+'-svg').innerHTML=d.draw();
  const anim=document.getElementById(side+'-anim');anim.className='';
  if(alive(m)){anim.classList.add(d.anim);if(m.status==='burn')anim.classList.add('status-burn');else if(m.status==='paralysis')anim.classList.add('status-para')}
}
function updateHpBar(m,side){
  setHpVisual(m,side);
  document.getElementById(side+'-hptxt').textContent=`${m.hp} / ${m.maxHp}`;
  if(side==='p'){const xb=document.getElementById('p-xpbar');if(xb)xb.style.width=xpPct(m)+'%'}
}
/* ===== JUICE（演出16選・rpg）: 演出層のみ。ルール・計算・通信には触れない ===== */
const __JUICE={hitstopT:0,slowmoT:0,lastShake:'',flyN:0,
  hitstop(ms){juiceHitstop(ms)},shake(kind){juiceShake(kind)},slowmo(){return juiceSlowmo()},
  rewardFly(kind){juiceRewardFly(kind)},levelUpFx(){juiceLevelUpFx()},fleeGhost(){juiceFleeGhost()}};
window.__JUICE=__JUICE;
/* 01 ヒットストップ: モンとラップのCSSアニメだけを一瞬止める（粒子・数字は止めない＝桜井原則） */
function juiceHitstop(ms){
  const stage=document.getElementById('btl-stage');if(!stage)return;
  __JUICE.hitstopT=ms;stage.classList.add('hitstop');
  clearTimeout(juiceHitstop._t);
  juiceHitstop._t=setTimeout(()=>{stage.classList.remove('hitstop');__JUICE.hitstopT=0},ms);
}
/* 02 スクリーンシェイク: 大中小で揺れのパターン自体を変える（小=縦のみ／中=横／大=斜め混じりで最初強く収束） */
function juiceShake(kind){
  const stage=document.getElementById('btl-stage');if(!stage)return;
  const cls=kind==='l'?'screen-shake-l':kind==='s'?'screen-shake-s':'screen-shake';
  __JUICE.lastShake=kind;
  stage.classList.remove('screen-shake','screen-shake-s','screen-shake-l');void stage.offsetWidth;stage.classList.add(cls);
  setTimeout(()=>stage.classList.remove(cls),560);
}
/* 14 スローモーション: 決め手の瞬間に暗幕＋長いヒットストップ＋ひんしアニメを遅くする */
function juiceSlowmo(){
  const stage=document.getElementById('btl-stage');if(!stage)return 0;
  __JUICE.slowmoT=1;stage.classList.add('slowmo');
  const veil=document.createElement('div');veil.className='slowmo-veil';stage.appendChild(veil);setTimeout(()=>veil.remove(),1000);
  juiceHitstop(240);
  setTimeout(()=>{stage.classList.remove('slowmo');__JUICE.slowmoT=0},1650);
  return 260;
}
/* 09 報酬の吸い込み: 経験値=水色オーブ→自軍XPバー／お金=金オーブ→画面右上へ。到達でXPバーが弾む */
function juiceRewardFly(kind){
  const stage=document.getElementById('btl-stage');const ovl=document.getElementById('arena-ovl');
  const ew=document.getElementById('e-wrap'),pw=document.getElementById('p-wrap');
  if(!stage||!ovl||!ew||!pw)return;
  const sr=stage.getBoundingClientRect(),er=ew.getBoundingClientRect(),pr=pw.getBoundingClientRect();
  const sx=er.left-sr.left+er.width/2,sy=er.top-sr.top+er.height/2;
  const tx=kind==='money'?sr.width-26:pr.left-sr.left+pr.width/2,ty=kind==='money'?14:pr.top-sr.top+pr.height-6;
  const col=kind==='money'?'#ffd23d':'#54e0ff';
  const n=kind==='money'?5:6;
  for(let i=0;i<n;i++){
    const d=document.createElement('div');d.className='fly-dot';
    d.style.cssText=`left:${sx}px;top:${sy}px;background:${col};box-shadow:0 0 9px ${col},0 0 0 1.5px rgba(20,16,0,.45)`;
    ovl.appendChild(d);__JUICE.flyN++;
    const dx=tx-sx+(Math.random()*20-10),dy=ty-sy+(Math.random()*14-7);
    const anim=d.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:`translate(${dx*.55}px,${dy*.55-26}px) scale(.9)`,opacity:1,offset:.55},{transform:`translate(${dx}px,${dy}px) scale(.45)`,opacity:.9}],{duration:520+i*45,easing:'cubic-bezier(.3,.6,.4,1)'});
    anim.onfinish=()=>{d.remove();__JUICE.flyN--;if(kind!=='money'){const xb=document.getElementById('p-xpbar');if(xb){xb.classList.remove('xp-pulse');void xb.offsetWidth;xb.classList.add('xp-pulse')}}};
  }
}
/* 10 残像: 逃走成功時に自軍モンの残像を3枚流す */
function juiceFleeGhost(){
  const stage=document.getElementById('btl-stage');const ovl=document.getElementById('arena-ovl');const pw=document.getElementById('p-wrap');const svg=document.getElementById('p-svg');
  if(!stage||!ovl||!pw||!svg)return;
  const sr=stage.getBoundingClientRect(),wr=pw.getBoundingClientRect();
  for(let i=0;i<3;i++){
    const g=document.createElement('div');g.className='flee-ghost';
    g.style.cssText=`left:${wr.left-sr.left}px;top:${wr.top-sr.top}px;width:${wr.width}px;height:${wr.height}px;animation-delay:${i*70}ms`;
    g.innerHTML=`<svg width="100%" height="100%" viewBox="0 0 200 200">${svg.innerHTML}</svg>`;
    ovl.appendChild(g);setTimeout(()=>g.remove(),850);
  }
}
/* 15 レベルアップ演出: レベルアップ画面に光の柱＋星＋タイトルポップ。戦闘中は頭上にも LEVEL UP! */
function juiceLevelUpFx(){
  const ov=document.getElementById('ov-lv');if(!ov)return;
  const card=ov.querySelector('.card-white');if(!card)return;
  card.style.position='relative';
  const old=card.querySelector('.lv-pillar');if(old)old.remove();
  const pil=document.createElement('div');pil.className='lv-pillar';card.appendChild(pil);setTimeout(()=>pil.remove(),1600);
  const title=card.querySelector('.font-black.text-xl');
  if(title){title.classList.remove('lv-title-pop');void title.offsetWidth;title.classList.add('lv-title-pop')}
  for(let i=0;i<10;i++){
    const s=document.createElement('div');s.className='lv-star';
    s.style.left=(12+Math.random()*76)+'%';s.style.bottom=(18+Math.random()*30)+'%';s.style.animationDelay=(Math.random()*.35)+'s';
    card.appendChild(s);setTimeout(()=>s.remove(),1700);
  }
  if(typeof BT!=='undefined'&&BT&&curScreen==='sc-battle')spawnDmg('p','LEVEL UP!','crit');
}
/* 13 土煙: フィールド歩行で離れたタイルの足元に小さな土煙 */
function fldDust(x,y){
  const tt=tileAt(x,y);if(!['grass','path','floor','flower'].includes(tt))return;
  const g=document.getElementById('field-grid');if(!g)return;
  const cell=g.children[y*FIELD_W+x];if(!cell)return;
  const d=document.createElement('span');d.className='fld-dust';cell.appendChild(d);setTimeout(()=>d.remove(),420);
}
function hitAnim(side){
  const el=document.getElementById(side+'-anim');el.classList.remove('mon-hit');void el.offsetWidth;el.classList.add('mon-hit');
  setTimeout(()=>el.classList.remove('mon-hit'),500);
  /* 03 つぶれと伸び: 被弾側ラップを横につぶしてから伸ばして戻す */
  const wrap=document.getElementById(side+'-wrap');
  if(wrap){wrap.classList.remove('hit-squash');void wrap.offsetWidth;wrap.classList.add('hit-squash');setTimeout(()=>wrap.classList.remove('hit-squash'),400)}
  /* 01 ヒットストップ（通常ヒット） */
  juiceHitstop(90);
}
function screenFx(type){
  if(type==='hurt'){const v=document.createElement('div');v.className='dmg-vignette';document.body.appendChild(v);setTimeout(()=>v.remove(),600)}
  const el=document.createElement('div');el.className=type==='crit'?'crit-flash':'supereff-flash';document.body.appendChild(el);
  setTimeout(()=>el.remove(),600);
  /* 02 強さでシェイクのパターンを変える＋強い一撃ほどヒットストップを長く */
  juiceShake(type==='crit'?'l':type==='supereff'?'m':'s');
  if(type==='crit')juiceHitstop(150);else if(type==='supereff')juiceHitstop(120);
}
/* ===== 戦闘演出：ダメージ数字・粒子・斬撃 ===== */
const TYPE_FX_COLORS={fire:['#ff6a00','#ffb347','#ff2d00','#ffd23d'],water:['#38b6ff','#a8e4ff','#1a6aff','#d8f6ff'],electric:['#ffe93d','#fff7a8','#ffb800','#ffffff'],grass:['#4ade80','#bbf7a0','#16a34a','#e6ffb0'],fairy:['#ff9fd8','#ffd7f0','#c084fc','#ffffff'],ghost:['#a78bfa','#6d28d9','#ddd6fe','#7c3aed'],dragon:['#fb923c','#f43f5e','#facc15','#ffedd5'],normal:['#ffffff','#d6deeb','#ffb04a','#f8fafc'],poison:['#d946ef','#a21caf','#f0abfc','#e879f9']};
function spawnDmg(side,text,cls){
  const stage=document.getElementById('btl-stage');const wrap=document.getElementById(side+'-wrap');
  if(!stage||!wrap)return;
  const sr=stage.getBoundingClientRect(),wr=wrap.getBoundingClientRect();
  const el=document.createElement('div');
  el.className='dmg-float'+(cls?' '+cls:'');
  el.textContent=text;
  el.style.left=(wr.left-sr.left+wr.width/2+(Math.random()*16-8))+'px';
  el.style.top=(wr.top-sr.top+2)+'px';
  stage.appendChild(el);setTimeout(()=>el.remove(),1250);
}
function attackFx(fromSide,moveType){
  const targetSide=fromSide==='p'?'e':'p';
  const aw=document.getElementById(fromSide+'-wrap');
  if(aw){const cls=fromSide==='p'?'lunge-p':'lunge-e';aw.classList.remove('lunge-p','lunge-e');void aw.offsetWidth;aw.classList.add(cls);setTimeout(()=>aw.classList.remove(cls),450)}
  const ovl=document.getElementById('arena-ovl');const stage=document.getElementById('btl-stage');const tw=document.getElementById(targetSide+'-wrap');
  if(!ovl||!stage||!tw)return;
  const sr=stage.getBoundingClientRect(),wr=tw.getBoundingClientRect();
  const cx=wr.left-sr.left+wr.width/2,cy=wr.top-sr.top+wr.height/2;
  const cols=TYPE_FX_COLORS[moveType]||TYPE_FX_COLORS.normal;
  const n=moveType==='normal'?22:34; /* FX再構築: 属性ヒット粒子を倍増 */
  for(let i=0;i<n;i++){
    const p=document.createElement('div');p.className='fx-particle';
    const sz=3+Math.random()*6;
    p.style.cssText=`left:${cx}px;top:${cy}px;width:${sz}px;height:${sz}px;background:${cols[i%cols.length]};box-shadow:0 0 7px ${cols[i%cols.length]}`;
    const ang=Math.random()*Math.PI*2,dist=26+Math.random()*52;
    p.style.setProperty('--dx',Math.cos(ang)*dist+'px');p.style.setProperty('--dy',(Math.sin(ang)*dist-10)+'px');
    ovl.appendChild(p);setTimeout(()=>p.remove(),600);
  }
  const ring=document.createElement('div');ring.className='fx-ring';
  ring.style.cssText=`left:${cx}px;top:${cy}px;width:88px;height:88px;border-color:${cols[0]}`;
  ovl.appendChild(ring);setTimeout(()=>ring.remove(),560);
  const ring2=document.createElement('div');ring2.className='fx-ring';
  ring2.style.cssText=`left:${cx}px;top:${cy}px;width:52px;height:52px;border-color:#ffffff;animation-delay:.07s`;
  ovl.appendChild(ring2);setTimeout(()=>ring2.remove(),560);
  /* 04 パーティクルに暗い破片を混ぜる（明るい背景でも見えるように＝桜井原則） */
  for(let i=0;i<4;i++){
    const s=document.createElement('div');s.className='fx-shard';
    const sz=3+Math.random()*4;
    s.style.cssText=`left:${cx}px;top:${cy}px;width:${sz+3}px;height:${sz}px;background:${i%2?'#141c2e':'#3a2c18'};box-shadow:0 0 3px rgba(0,0,0,.5)`;
    const ang=Math.random()*Math.PI*2,dist=20+Math.random()*40;
    s.style.setProperty('--dx',Math.cos(ang)*dist+'px');s.style.setProperty('--dy',(Math.sin(ang)*dist+6)+'px');
    ovl.appendChild(s);setTimeout(()=>s.remove(),520);
  }
  if(moveType==='normal'||moveType==='dragon'||moveType==='ghost'){
    const sl=document.createElement('div');sl.className='fx-slash';
    sl.style.left=(cx-37)+'px';sl.style.top=(cy-6)+'px';
    ovl.appendChild(sl);setTimeout(()=>sl.remove(),320);
  }
}
function faintFx(side){const a=document.getElementById(side+'-anim');if(a){a.classList.remove('mon-hit');a.classList.add('faint-out')}}
function battleEnter(){
  const ew=document.getElementById('e-wrap'),pw=document.getElementById('p-wrap');
  if(ew){ew.classList.remove('enter-e');void ew.offsetWidth;ew.classList.add('enter-e');setTimeout(()=>ew.classList.remove('enter-e'),500)}
  if(pw){pw.classList.remove('enter-p');void pw.offsetWidth;pw.classList.add('enter-p');setTimeout(()=>pw.classList.remove('enter-p'),500)}
}
function enemyEnter(){
  const ew=document.getElementById('e-wrap');
  if(ew){ew.classList.remove('enter-e');void ew.offsetWidth;ew.classList.add('enter-e');setTimeout(()=>ew.classList.remove('enter-e'),500)}
}
// MENUS
function showMain(){
  document.getElementById('menu-main').classList.remove('hidden');
  ['menu-moves','menu-switch'].forEach(id=>document.getElementById(id).classList.add('hidden'));
}
function disableMenu(b){
  ['menu-main','menu-moves'].forEach(id=>{document.getElementById(id).style.pointerEvents=b?'none':''});
}
function onFight(){
  sfx('select');
  const p=BT.player;
  document.getElementById('menu-main').classList.add('hidden');
  document.getElementById('menu-moves').classList.remove('hidden');
  const mb=document.getElementById('move-btns');mb.innerHTML='';
  p.moves.forEach((mv,idx)=>{
    const d=MV[mv.id];const tc=tcol(d.type);const out=mv.pp===0;
    const btn=document.createElement('button');
    btn.className='move-btn'+(out?' depleted':'');
    let effHtml='';
    if(d.power>0&&BT&&BT.enemy){
      const ef=typeEff(d.type,mtype(BT.enemy));
      if(ef===0)effHtml='<span class="move-eff" style="color:#8ea6c8">✖ むこう</span>';
      else if(ef>1)effHtml='<span class="move-eff" style="color:#ffb02e">▲ こうか大</span>';
      else if(ef<1)effHtml='<span class="move-eff" style="color:#7d8aa5">▼ こうか小</span>';
    }
    const ppCls=mv.pp<=3&&mv.pp>0?' pp-low':'';
    btn.innerHTML=`<span style="font-size:18px">${d.emoji}</span><span style="font-size:10px">${d.name}</span><div class="flex items-center gap-1 mt-0.5"><span class="tbadge" style="background:${tc.bg};color:${tc.t}">${d.type.toUpperCase()}</span><span class="sl${ppCls}">PP ${mv.pp}/${mv.maxPp}</span></div><div class="sl" style="letter-spacing:.02em">威力 ${d.power||'—'} · 命中 ${d.acc}</div>${effHtml}`;
    if(!out)btn.onclick=()=>doPlayerMove(idx);
    mb.appendChild(btn);
  });
}
function onSwitch(){
  sfx('select');
  document.getElementById('menu-main').classList.add('hidden');
  document.getElementById('menu-switch').classList.remove('hidden');
  const sl=document.getElementById('switch-list');sl.innerHTML='';
  G.party.forEach((m,i)=>{
    if(i===BT.playerIdx)return;
    const d=M[m.sp];const tc=tcol(d.type);const off=!alive(m);
    const btn=document.createElement('button');
    btn.className='w-full bbtn flex items-center gap-3 p-3 rounded-2xl text-left card'+(off?' opacity-30 pointer-events-none':'');
    btn.innerHTML=`<div style="width:44px;height:44px;background:${d.bg};border-radius:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0"><svg width="40" height="40" viewBox="0 0 200 200">${d.draw()}</svg></div>
    <div class="flex-1 min-w-0"><div class="flex items-center gap-1.5 mb-0.5"><span class="font-black text-sm text-white">${mname(m)}</span><span class="tbadge" style="background:${tc.bg};color:${tc.t}">${d.type.toUpperCase()}</span></div><div class="sl">Lv.${m.lv} · HP ${m.hp}/${m.maxHp}</div></div>`;
    if(!off)btn.onclick=()=>doSwitch(i);
    sl.appendChild(btn);
  });
}
function onItem(){
  showDialog('🎒','どうぐ','どのどうぐを使いますか？','キャンセル',null);
  const dlg=document.getElementById('ov-dlg');
  // rebuild dialog with item list
  const msgEl=document.getElementById('dlg-msg');msgEl.innerHTML='';
  const container=document.createElement('div');container.className='space-y-2 mb-4 text-left';
  const healItems=Object.entries(G.items||{}).filter(([id,cnt])=>cnt>0&&ITEMS_DEF[id]);
  if(!healItems.length){msgEl.textContent='どうぐを持っていない';return}
  healItems.forEach(([id,cnt])=>{
    const def=ITEMS_DEF[id];if(!def||(def.type!=='heal'&&def.type!=='status'))return;
    const btn=document.createElement('button');
    btn.className='w-full flex items-center gap-3 p-3 rounded-xl bbtn';
    btn.style.cssText='background:rgba(0,0,0,.06);border:1px solid #eee;font-size:13px;font-weight:700;color:#111';
    btn.innerHTML=`<span>${def.emoji}</span><div class="flex-1 text-left"><div>${def.name}</div><div style="font-size:11px;color:#888">${def.desc}</div></div><span style="font-size:11px;color:#888">×${cnt}</span>`;
    btn.onclick=()=>{
      document.getElementById('ov-dlg').classList.add('hidden');
      document.getElementById('ov-dlg').classList.remove('flex');
      useBattleItem(id);
    };
    container.appendChild(btn);
  });
  msgEl.appendChild(container);
}
function useBattleItem(id){
  const def=ITEMS_DEF[id];if(!def)return;
  const p=BT.player;
  if(def.healHp==='revive'){showToast('バトル中は使えない！');return}
  if(def.type==='heal'){
    const old=p.hp;p.hp=Math.min(p.maxHp,p.hp+(def.healHp||0));
    setMsg(`${mname(p)}に\n${def.name}を使った！\nHP+${p.hp-old}！`);
    G.items[id]--;if(G.items[id]<=0)delete G.items[id];save();
    updateHpBar(p,'p');
    if(p.hp>old){spawnDmg('p','+'+(p.hp-old),'heal');sfx('heal')}
  } else if(def.type==='status'){
    const cures=def.cureStatus||[];
    if(p.status&&(cures.includes('all')||cures.includes(p.status))){
      p.status=null;setMsg(`${mname(p)}の\n${def.name}で 状態が治った！`);
      G.items[id]--;if(G.items[id]<=0)delete G.items[id];save();
      renderMon(p,'p');
    } else {setMsg('効果がなかった…');return}
  }
  disableMenu(true);
  setTimeout(async()=>{
    if(alive(BT.enemy))await enemyTurnAsync();
    busy=false;disableMenu(false);showMain();
  },1200);
}
function onCatch(){
  if(!BT.isWild)return;
  const total=getTotalBalls();
  if(total<=0){setMsg('ボールが ない！\n先に補充しよう。');return}
  // pick best ball: 所持する中で最も捕獲倍率が高いボールを選ぶ。
  // ※旧実装はキー名の取り違え（G.superOrb は存在せず正しくは G.superOrbs）と
  //   後段の無条件上書き（通常オーブ所持時に ballId='orb' へ戻す）により、
  //   グッドオーブが通常オーブと併せ持ちだと一切使われず捕獲率が上がらなかった。
  let ballId='orb';
  if((G.superOrbs||0)>0)ballId='superOrb';
  else if((G.goodOrbs||0)>0)ballId='goodOrb';
  const gKey=ballId==='orb'?'orbs':ballId==='goodOrb'?'goodOrbs':'superOrbs';
  G[gKey]--;save();
  document.getElementById('orb-label').textContent=`オーブ(${getTotalBalls()})`;
  disableMenu(true);
  const e=BT.enemy;
  const def=ITEMS_DEF[ballId];const mul=def?def.catchMul:1;
  /* 捕獲率: 残HP・状態異常・種族ごとの捕まえにくさ・ボールの性能で決まる */
  const spMul=CATCH_MUL[e.sp]||1;
  const statusBonus=e.status==='sleep'?0.18:(e.status==='paralysis'||e.status==='burn'||e.status==='poison')?0.10:0;
  const catchRate=Math.max(.02,Math.min(.97,(0.30+(1-hpPct(e))*0.55+statusBonus)*spMul*mul));
  const rng=Math.random();
  const ballEl=document.getElementById('catch-ball');
  const eAnim=document.getElementById('e-anim');
  if(ballEl){ballEl.textContent=def?def.emoji:'🔮';ballEl.style.display='flex';ballEl.classList.remove('ball-wobble','ball-caught')}
  if(eAnim)eAnim.style.visibility='hidden';
  const shakes=['...1...','...2...','...3...'];let i=0;
  const shake=()=>{
    setMsg(shakes[i]||'...');sfx('shake');
    if(ballEl){ballEl.classList.remove('ball-wobble');void ballEl.offsetWidth;ballEl.classList.add('ball-wobble')}
    i++;
    if(i<3)setTimeout(shake,600);
    else setTimeout(()=>{
      if(rng<catchRate){
        BT.caught=true;pendCatch=e;addSeen(e.sp);addCaught(e.sp);G.flags.firstCatch=true;
        sfx('catch');
        if(ballEl)ballEl.classList.add('ball-caught');
        setMsg(`${mname(e)}を\nつかまえた！`);
        setTimeout(()=>{
          if(ballEl)ballEl.style.display='none';
          if(eAnim)eAnim.style.visibility='';
          document.getElementById('ov-catch').classList.remove('hidden');
          document.getElementById('ov-catch').classList.add('flex');
          document.getElementById('catch-name').textContent=`${M[e.sp].name} · Lv.${e.lv}`;
          document.getElementById('catch-svg').innerHTML=M[e.sp].draw();
          spawnConfetti();
        },700);
      } else {
        /* 捕獲失敗は「ボールから出た」だけであり逃走ではない（旧実装は失敗のたびに
           「にげてしまった！」と表示し、捕まえられない＝逃げられると誤認させていた）。
           バトルは継続し、どうぐ使用時などと同様に相手のターンへ進む。 */
        if(ballEl)ballEl.style.display='none';
        if(eAnim)eAnim.style.visibility='';
        setMsg(`${mname(e)}は\nボールから出てしまった！`);
        setTimeout(async()=>{
          if(BT&&alive(BT.enemy))await enemyTurnAsync();
          if(BT&&!BT.caught&&curScreen==='sc-battle'){disableMenu(false);showMain()}
        },1100);
      }
    },600);
  };
  setMsg(`${def?def.emoji:'🔮'} ${def?def.name:'オーブ'}を なげた！`);
  sfx('throw');
  setTimeout(shake,500);
}
/* 種族ごとの捕まえにくさ（進化形・最終形ほど低い） */
const CATCH_MUL={AA:.65,BB:.65,CC:.65,GR2:.65,WA2:.65,EL2:.65,AAA:.35,BBB:.35,CCA:.35};
function onRun(){
  if(BT.type==='trainer'||BT.type==='e4'){setMsg('トレーナー戦では\nにげられない！');return}
  const rate=Math.min(.9,(BT.player.spd/(BT.enemy.spd||1))*.8+.2);
  if(Math.random()<rate){setMsg('うまくにげられた！');juiceFleeGhost();setTimeout(()=>{backToWorld()},1200)}
  else{setMsg('にげられなかった！');disableMenu(true);setTimeout(()=>{enemyTurnCb(()=>{disableMenu(false);showMain()})},1200)}
}
// BATTLE LOGIC
async function doPlayerMove(idx){
  if(busy)return;busy=true;disableMenu(true);showMain();
  const p=BT.player,e=BT.enemy;const mv=p.moves[idx];mv.pp=Math.max(0,mv.pp-1);
  if(p.status==='sleep'){
    p.aTurns--;
    if(p.aTurns<=0){p.status=null;setMsg(`${mname(p)}は めをさました！`)}
    else{setMsg(`${mname(p)}は ねむっている…`)}
    await wait(1100);if(alive(e))await enemyTurnAsync();
    busy=false;disableMenu(false);showMain();return;
  }
  if(p.status==='paralysis'&&Math.random()<.25){
    setMsg(`${mname(p)}は まひで\n うごけない！`);await wait(1100);
    if(alive(e))await enemyTurnAsync();busy=false;disableMenu(false);showMain();return;
  }
  if(await confusionCheck(p,'p')){
    if(!alive(p)){await playerFaint();busy=false;return}
    if(alive(e))await enemyTurnAsync();busy=false;disableMenu(false);showMain();return;
  }
  const md=MV[mv.id];let msg=`${mname(p)}の\n${md.emoji} ${md.name}！`;
  attackFx('p',md.type,mv.id);
  if(md.acc<100&&Math.random()*100>=md.acc){
    setMsg(msg+'\nしかし はずれた！');spawnDmg('e','MISS','miss');sfx('cancel');
    await wait(1000);
    if(alive(e))await enemyTurnAsync();
    busy=false;disableMenu(false);showMain();return;
  }
  if(md.power>0){
    const res=calcDmg(p,e,mv);e.hp=Math.max(0,e.hp-res.dmg);
    if(res.crit){msg+='\nきゅうしょに あたった！';screenFx('crit')}
    if(res.eff>1){msg+='\nこうかはばつぐんだ！';if(!res.crit)screenFx('supereff')}
    else if(res.eff<1&&res.eff>0)msg+='\nこうかはいまひとつ…';
    else if(res.eff===0)msg+='\nこうかがない…';
    msg+=`\n${mname(e)}に ${res.dmg}ダメージ！`;
    setMsg(msg);await wait(200);hitAnim('e');updateHpBar(e,'e');
    spawnDmg('e',res.dmg,res.crit?'crit':'');
    sfx(res.crit?'crit':res.eff>1?'super':'hit');
    if(alive(e)){const em=applyHitEff(md.eff,e,p);if(em){setMsg(msg+em);sfx('status');await wait(600)}}
  } else {
    const effMsg=applyEff(md.eff,e,p);msg+=effMsg||'\nしかし うまくきまらなかった…';
    setMsg(msg);await wait(200);hitAnim('e');updateHpBar(e,'e');
    if(effMsg)sfx('status');
  }
  // status ticks (burn / poison)
  let tickMsg='';
  if(p.status==='burn'&&alive(p)){const bd=Math.max(1,Math.floor(p.maxHp/16));p.hp=Math.max(0,p.hp-bd);tickMsg+=`\n${mname(p)}は やけどで ダメージ！`}
  if(p.status==='poison'&&alive(p)){const pd=Math.max(1,Math.floor(p.maxHp/8));p.hp=Math.max(0,p.hp-pd);tickMsg+=`\n${mname(p)}は どくで ダメージ！`}
  if(tickMsg){setMsg(msg+tickMsg);updateHpBar(p,'p')}
  await wait(1100);
  if(!alive(e)){await enemyFaint();busy=false;return}
  if(!alive(p)){await playerFaint();busy=false;return}
  await enemyTurnAsync();busy=false;disableMenu(false);showMain();
}
async function enemyTurnAsync(){
  const e=BT.enemy,p=BT.player;
  if(!alive(e)||!alive(p))return;
  if(e.status==='sleep'){
    e.aTurns--;
    if(e.aTurns<=0){e.status=null;setMsg(`${mname(e)}は めをさました！`);await wait(900)}
    else{setMsg(`${mname(e)}は ねむっている…`);await wait(900)}
    updateHpBar(e,'e');return;
  }
  if(e.status==='paralysis'&&Math.random()<.25){setMsg(`${mname(e)}は まひで うごけない！`);await wait(900);return}
  if(await confusionCheck(e,'e')){
    if(!alive(e)){await enemyFaint();return}
    return;
  }
  const avail=e.moves.filter(mv=>mv.pp>0);
  if(!avail.length){setMsg(`${mname(e)}には わざが ない！`);await wait(900);return}
  const mv=avail[Math.floor(Math.random()*avail.length)];mv.pp=Math.max(0,mv.pp-1);
  const md=MV[mv.id];let msg=`${mname(e)}の\n${md.emoji} ${md.name}！`;
  attackFx('e',md.type,mv.id);
  if(md.acc<100&&Math.random()*100>=md.acc){
    setMsg(msg+'\nしかし はずれた！');spawnDmg('p','MISS','miss');
    await wait(1000);return;
  }
  if(md.power>0){
    const res=calcDmg(e,p,mv);p.hp=Math.max(0,p.hp-res.dmg);
    if(res.crit){msg+='\nきゅうしょに あたった！';screenFx('crit')}
    if(res.eff>1)msg+='\nこうかはばつぐんだ！';
    else if(res.eff<1&&res.eff>0)msg+='\nこうかはいまひとつ…';
    msg+=`\n${mname(p)}に ${res.dmg}ダメージ！`;
    setMsg(msg);await wait(200);hitAnim('p');updateHpBar(p,'p');
    spawnDmg('p',res.dmg,res.crit?'crit':'');
    sfx(res.crit?'crit':res.eff>1?'super':'hit');
    if(res.dmg>=p.maxHp*0.25)screenFx('hurt');
    if(alive(p)){const em=applyHitEff(md.eff,p,e);if(em){setMsg(msg+em);sfx('status');await wait(600)}}
  } else {
    const effMsg=applyEff(md.eff,p,e);msg+=effMsg||'';
    setMsg(msg);await wait(200);hitAnim('p');updateHpBar(p,'p');
    if(effMsg)sfx('status');
  }
  // status ticks (burn / poison)
  if(e.status==='burn'&&alive(e)){const bd=Math.max(1,Math.floor(e.maxHp/16));e.hp=Math.max(0,e.hp-bd);updateHpBar(e,'e')}
  if(e.status==='poison'&&alive(e)){const pd=Math.max(1,Math.floor(e.maxHp/8));e.hp=Math.max(0,e.hp-pd);updateHpBar(e,'e')}
  await wait(1100);
  if(!alive(e)){await enemyFaint();return}
  if(!alive(p))await playerFaint();
}
function enemyTurnCb(cb){
  const e=BT.enemy,p=BT.player;
  if(!alive(e)||!alive(p)){if(cb)cb();return}
  const avail=e.moves.filter(mv=>mv.pp>0);
  if(!avail.length){setMsg(`${mname(e)}には わざが ない！`);setTimeout(cb,900);return}
  const mv=avail[Math.floor(Math.random()*avail.length)];mv.pp=Math.max(0,mv.pp-1);
  const md=MV[mv.id];let msg=`${mname(e)}の\n${md.emoji} ${md.name}！`;
  attackFx('e',md.type,mv.id);
  if(md.power>0){const res=calcDmg(e,p,mv);p.hp=Math.max(0,p.hp-res.dmg);msg+=`\n${mname(p)}に ${res.dmg}ダメージ！`;setMsg(msg);setTimeout(()=>{hitAnim('p');updateHpBar(p,'p');spawnDmg('p',res.dmg,res.crit?'crit':'');sfx(res.crit?'crit':'hit')},200)}
  else setMsg(msg);
  setTimeout(()=>{if(!alive(p)){playerFaint().then(cb)}else if(cb)cb()},1000);
}
async function enemyFaint(){
  const e=BT.enemy,p=BT.player;
  /* 14 スローモーション: 伝説・四傑/チャンピオン・ジムリーダーの決め手だけ見せ場にする */
  const decisive=!!BT.legend||BT.type==='e4'||(BT.type==='trainer'&&!!(BT.tr&&BT.tr.badge));
  setMsg(`${mname(e)}は たおれた！`);
  if(decisive){juiceSlowmo();await wait(280)}
  sfx('faint');faintFx('e');
  await wait(decisive?950:500);document.getElementById('e-anim').className='';await wait(400);
  if(BT.type==='trainer'||BT.type==='e4'){
    BT.enemyIdx++;
    if(BT.enemyIdx<BT.enemies.length){
      BT.enemy=BT.enemies[BT.enemyIdx];addSeen(BT.enemy.sp);
      setMsg(`${BT.type==='e4'?BT.e4.name:BT.tr.name}は\n次のモンスターを出した！`);
      await wait(1000);
      renderMon(BT.enemy,'e');document.getElementById('e-anim').classList.add(M[BT.enemy.sp].anim);enemyEnter();
      disableMenu(false);showMain();busy=false;return;
    }
    // all defeated
    if(BT.type==='trainer'){
      const tr=BT.tr;
      G.defeatedTrainers.push(tr.id);G.money=(G.money||0)+(tr.rewardMoney||0);
      if(tr.rewardOrbs)G.orbs=(G.orbs||0)+tr.rewardOrbs;
      G.party.filter(alive).forEach(pm=>giveExp(pm,tr.rewardExp||100));
      juiceRewardFly('exp');juiceRewardFly('money');
      G.flags['clear_'+BT.loc.id]=true;
      const pwCoins=(window.__pwRpgGrant?window.__pwRpgGrant((tr.rewardMoney||0)+(tr.rewardExp||100)*2):0);
      setMsg(`${tr.name}に勝利した！\n¥${tr.rewardMoney||0}もらった！${pwCoins>0?`\n🪙共通コイン +${pwCoins}`:''}`);
      // badge check
      if(tr.badge&&!G.badges.includes(tr.badge)){
        G.badges.push(tr.badge);
        const locBadge=BT.loc.gymBadge;
        pendBadge={id:tr.badge,name:locBadge?.name||'バッジ',emoji:locBadge?.emoji||'🏅',msg:tr.post};
      }
      save();await wait(1500);
      await processQueues();
      if(pendBadge){showBadgeCeremony(pendBadge);pendBadge=null;return}
      showDialog(tr.emoji,tr.name,tr.post,'もどる',()=>{afterTrainerWin(tr)});
    } else {
      // e4
      const e4=BT.e4;G.money=(G.money||0)+(e4.rewardMoney||0);
      if(e4.rewardOrbs)G.orbs=(G.orbs||0)+e4.rewardOrbs;
      G.party.filter(alive).forEach(pm=>giveExp(pm,e4.rewardExp||1000));
      juiceRewardFly('exp');juiceRewardFly('money');
      G.e4Progress=(G.e4Progress||0)+1;save();
      const pwCoins=(window.__pwRpgGrant?window.__pwRpgGrant((e4.rewardMoney||0)+(e4.rewardExp||1000)*2+(e4.isChampion?3000:0)):0);
      setMsg(`${e4.name}を 倒した！${pwCoins>0?`\n🪙共通コイン +${pwCoins}`:''}`);await wait(1500);
      await processQueues();
      if(e4.isChampion){
        sfx('win');
        document.getElementById('win-msg').textContent=e4.post;
        document.getElementById('ov-win').classList.remove('hidden');
        document.getElementById('ov-win').classList.add('flex');
        spawnConfetti();spawnConfettiEl('win-stars');
      } else {
        showDialog(e4.emoji,e4.name,e4.post,'次の戦いへ',()=>{backToWorld()});
      }
    }
  } else {
    // wild
    const expGain=Math.floor(e.lv*12+e.lv*Math.random()*4);
    const pwCoins=(window.__pwRpgGrant?window.__pwRpgGrant(expGain*3+(BT.legend?2000:0)):0);
    setMsg(`${mname(p)} が 経験値\n${expGain} もらった！${pwCoins>0?`\n🪙共通コイン +${pwCoins}`:''}`);
    giveExp(p,expGain);juiceRewardFly('exp');save();await wait(1400);
    await processQueues();
    if(BT.legend){G.flags.story_legend_done=true;save();showToast('伝説のモンスターとの戦いが終わった…')}
    if(!lvUpQueue.length&&!evoQueue.length){backToWorld()}
  }
}
async function playerFaint(){
  const p=BT.player;setMsg(`${mname(p)}は たおれた…`);
  sfx('faint');faintFx('p');
  await wait(600);document.getElementById('p-anim').className='';await wait(500);
  const next=G.party.find((m,i)=>i!==BT.playerIdx&&alive(m));
  if(!next){
    setMsg('もうたたかえない…\nハルカゼ町へ もどされた。');
    G.party.forEach(m=>{if(m.hp<=0)m.hp=1});
    G.currentLoc='masara';FLD=null;save();
    await wait(1800);openField('masara','load');return;
  }
  setMsg(`${mname(next)}、\nたのむ！`);await wait(900);
  BT.player=next;BT.playerIdx=G.party.indexOf(next);
  renderMon(next,'p');document.getElementById('p-anim').classList.add(M[next.sp].anim);
  disableMenu(false);showMain();busy=false;
}
async function doSwitch(idx){
  if(busy)return;busy=true;disableMenu(true);showMain();
  const m=G.party[idx];setMsg(`${mname(m)}、\nいけっ！`);await wait(800);
  if(BT.player)BT.player.conf=0; /* 交代すると混乱は解ける */
  BT.player=m;BT.playerIdx=idx;renderMon(m,'p');
  document.getElementById('p-anim').classList.add(M[m.sp].anim);
  if(alive(BT.enemy))await enemyTurnAsync();
  busy=false;disableMenu(false);showMain();
}
// EXP & LEVEL UP
function giveExp(m,exp){
  m.exp+=exp;
  while(m.exp>=expForLv(m.lv+1)){
    const old={hp:m.maxHp,atk:m.atk,def:m.def,spd:m.spd};
    m.lv++;
    const d=M[m.sp];
    m.maxHp=scaleStat(d.base.hp,m.lv);m.hp=Math.min(m.hp+m.maxHp-old.hp,m.maxHp);
    m.atk=scaleStat(d.base.atk,m.lv);m.def=scaleStat(d.base.def,m.lv);m.spd=scaleStat(d.base.spd,m.lv);
    // new moves (レベル習得テーブル)
    const ids=learnedAt(m.sp,m.lv);const autoLearned=[];
    if(ids){
      m.declined=Array.isArray(m.declined)?m.declined:[];
      ids.forEach(id=>{
        if(m.moves.some(mv=>mv.id===id)||m.declined.includes(id))return;
        if(learnQueue.some(q=>q.m===m&&q.moveId===id))return;
        if(m.moves.length<4){m.moves.push({id,pp:MV[id].pp,maxPp:MV[id].pp});autoLearned.push(id)}
        else learnQueue.push({m,moveId:id});
      });
    }
    lvUpQueue.push({m,old,learned:autoLearned});
    if(d.evolveAt&&m.lv>=d.evolveAt&&d.evolveTo&&M[d.evolveTo])evoQueue.push({m,from:m.sp,to:d.evolveTo});
  }
}
async function processQueues(){
  while(lvUpQueue.length){
    const{m,old,learned}=lvUpQueue.shift();
    document.getElementById('lv-monname').textContent=`${mname(m)} → Lv.${m.lv}`;
    const diff={hp:m.maxHp-old.hp,atk:m.atk-old.atk,def:m.def-old.def,spd:m.spd-old.spd};
    document.getElementById('lv-stats').innerHTML=
      `<div class="flex justify-between"><span>HP</span><span>${old.hp} → ${m.maxHp} <span style="color:#22c55e">+${diff.hp}</span></span></div>`+
      `<div class="flex justify-between"><span>こうげき</span><span>${old.atk} → ${m.atk} <span style="color:#22c55e">+${diff.atk}</span></span></div>`+
      `<div class="flex justify-between"><span>ぼうぎょ</span><span>${old.def} → ${m.def} <span style="color:#22c55e">+${diff.def}</span></span></div>`+
      `<div class="flex justify-between"><span>すばやさ</span><span>${old.spd} → ${m.spd} <span style="color:#22c55e">+${diff.spd}</span></span></div>`+
      ((learned&&learned.length)?`<div class="pt-1" style="color:#7c3aed;font-weight:800">✨ あたらしい技「${learned.map(id=>MV[id].name).join('」「')}」を覚えた！</div>`:'');
    document.getElementById('ov-lv').classList.remove('hidden');document.getElementById('ov-lv').classList.add('flex');
    sfx('lvup');juiceLevelUpFx();
    await new Promise(r=>{lvResolveFn=r});
  }
  while(learnQueue.length){
    const{m,moveId}=learnQueue.shift();
    if(m.moves.some(mv=>mv.id===moveId))continue;
    if(m.moves.length<4){m.moves.push({id:moveId,pp:MV[moveId].pp,maxPp:MV[moveId].pp});continue}
    await showLearnPrompt(m,moveId);
  }
  while(evoQueue.length){
    const{m,from,to}=evoQueue.shift();
    const newD=M[to];if(!newD)continue;
    m.sp=to;G.flags.evolved=true;const old={hp:m.maxHp,atk:m.atk,def:m.def,spd:m.spd};
    m.maxHp=scaleStat(newD.base.hp,m.lv);m.hp=Math.min(m.hp+(m.maxHp-old.hp),m.maxHp);
    m.atk=scaleStat(newD.base.atk,m.lv);m.def=scaleStat(newD.base.def,m.lv);m.spd=scaleStat(newD.base.spd,m.lv);
    m.moves=buildMoves(to,m.lv);
    await showEvo(m,from,to);
  }
  if(BT&&BT.player&&curScreen==='sc-battle'){renderMon(BT.player,'p');disableMenu(false);showMain();}
  save();
  if(curScreen==='sc-battle'&&!lvUpQueue.length&&!evoQueue.length){
    backToWorld();
  }
}
let lvResolveFn=null;
function closeLvUp(){
  document.getElementById('ov-lv').classList.add('hidden');document.getElementById('ov-lv').classList.remove('flex');
  if(lvResolveFn){lvResolveFn();lvResolveFn=null}
}
/* 技の入れ替えUI: 4つ埋まっている時に新しい技を覚えるか選ぶ */
let learnResolveFn=null,learnCtx=null;
function showLearnPrompt(m,moveId){
  return new Promise(res=>{
    learnCtx={m,moveId};learnResolveFn=res;
    const nd=MV[moveId];const ntc=tcol(nd.type);
    document.getElementById('learn-title').textContent=`${mname(m)}は「${nd.name}」を覚えたい！`;
    document.getElementById('learn-new').innerHTML=`<span style="font-size:20px">${nd.emoji}</span><div class="flex-1 min-w-0"><div class="font-bold text-sm text-gray-800">${nd.name}</div><div style="font-size:9px;color:#aaa">${nd.desc}</div></div><span class="tbadge" style="background:${ntc.bg};color:${ntc.t}">${nd.type.toUpperCase()}</span><span class="sl">PP ${nd.pp}</span>`;
    const list=document.getElementById('learn-list');list.innerHTML='';
    m.moves.forEach((mv,i)=>{
      const md=MV[mv.id];const tc2=tcol(md.type);
      const b=document.createElement('button');
      b.className='w-full flex items-center gap-2 bg-gray-50 rounded-xl p-2.5 bbtn text-left';
      b.innerHTML=`<span style="font-size:16px">${md.emoji}</span><div class="flex-1 min-w-0"><div class="font-bold text-sm text-gray-800">${md.name}</div><div style="font-size:9px;color:#aaa">${md.desc}</div></div><span class="tbadge" style="background:${tc2.bg};color:${tc2.t}">${md.type.toUpperCase()}</span><span class="sl">${mv.pp}/${mv.maxPp}</span>`;
      b.onclick=()=>learnPick(i);
      list.appendChild(b);
    });
    document.getElementById('ov-learn').classList.remove('hidden');document.getElementById('ov-learn').classList.add('flex');
    sfx('lvup');
  });
}
function learnPick(idx){
  if(!learnCtx)return;
  const{m,moveId}=learnCtx;
  m.moves[idx]={id:moveId,pp:MV[moveId].pp,maxPp:MV[moveId].pp};
  finishLearn();
}
function learnSkip(){
  if(!learnCtx)return;
  const{m,moveId}=learnCtx;
  m.declined=Array.isArray(m.declined)?m.declined:[];if(!m.declined.includes(moveId))m.declined.push(moveId);
  finishLearn();
}
function finishLearn(){
  document.getElementById('ov-learn').classList.add('hidden');document.getElementById('ov-learn').classList.remove('flex');
  learnCtx=null;
  if(learnResolveFn){learnResolveFn();learnResolveFn=null}
  save();
}
async function showEvo(m,from,to){
  const d=M[to];
  const ovEl=document.getElementById('ov-evo');const stars=document.getElementById('evo-stars');
  stars.innerHTML='';for(let i=0;i<80;i++){const s=document.createElement('div');s.style.cssText=`position:absolute;left:${Math.random()*100}%;top:${Math.random()*100}%;width:${2+Math.random()*4}px;height:${2+Math.random()*4}px;background:#fff;border-radius:50%;opacity:${.2+Math.random()*.8}`;stars.appendChild(s)}
  const svgEl=document.getElementById('evo-svg');svgEl.innerHTML=d.draw();svgEl.style.opacity='0';svgEl.style.transition='opacity 1s';
  document.getElementById('evo-label').style.opacity='0';document.getElementById('evo-label').style.transition='opacity .5s';
  document.getElementById('evo-title').style.opacity='0';document.getElementById('evo-title').style.transition='opacity .5s';
  document.getElementById('evo-sub').style.opacity='0';document.getElementById('evo-sub').style.transition='opacity .5s';
  document.getElementById('evo-btn').style.opacity='0';document.getElementById('evo-btn').style.transition='opacity .5s';
  ovEl.classList.remove('hidden');ovEl.classList.add('flex');
  sfx('evo');
  await wait(400);svgEl.style.opacity='1';svgEl.classList.add('evo-glow');
  await wait(800);document.getElementById('evo-label').style.opacity='1';
  await wait(600);document.getElementById('evo-title').textContent=d.name.toUpperCase();document.getElementById('evo-title').style.opacity='1';
  document.getElementById('evo-sub').textContent=`${M[from].name} → ${d.name}！`;document.getElementById('evo-sub').style.opacity='1';
  await wait(600);document.getElementById('evo-btn').style.opacity='1';
  await new Promise(r=>{evoResolveFn=r});
}
let evoResolveFn=null;
function closeEvo(){
  document.getElementById('ov-evo').classList.add('hidden');document.getElementById('ov-evo').classList.remove('flex');
  if(evoResolveFn){evoResolveFn();evoResolveFn=null}
}
// CATCH
function catchToParty(){
  if(!pendCatch)return;
  if(G.party.length<6)G.party.push(pendCatch);else G.box.push(pendCatch);
  if(BT&&BT.legend){G.flags.story_legend_done=true}
  pendCatch=null;save();
  document.getElementById('ov-catch').classList.add('hidden');document.getElementById('ov-catch').classList.remove('flex');
  backToWorld();
}
function catchToBox(){
  if(!pendCatch)return;
  G.box.push(pendCatch);pendCatch=null;save();
  if(BT&&BT.legend){G.flags.story_legend_done=true;save()}
  document.getElementById('ov-catch').classList.add('hidden');document.getElementById('ov-catch').classList.remove('flex');
  backToWorld();
}
// BADGE CEREMONY
function showBadgeCeremony(badge){
  sfx('badge');
  document.getElementById('badge-emoji-big').textContent=badge.emoji;
  document.getElementById('badge-name-big').textContent=badge.name.toUpperCase();
  document.getElementById('badge-msg-big').textContent=badge.msg||'おめでとう！';
  document.getElementById('badge-icon-big').textContent=badge.emoji;
  document.getElementById('ov-badge').classList.remove('hidden');document.getElementById('ov-badge').classList.add('flex');
  spawnConfetti();
}
function closeBadge(){
  document.getElementById('ov-badge').classList.add('hidden');document.getElementById('ov-badge').classList.remove('flex');
  backToWorld();
}
function winReturn(){
  document.getElementById('ov-win').classList.add('hidden');document.getElementById('ov-win').classList.remove('flex');
  if(!G.flags.endingSeen){showEnding();return}
  G.flags.champion=true;save();
  backToWorld();
}
// PARTY
function renderParty(){
  const pc=document.getElementById('party-cards');pc.innerHTML='';
  G.party.forEach((m,i)=>{
    const d=M[m.sp];const tc=tcol(d.type);const isAlive=alive(m);
    const div=document.createElement('div');div.className='card p-3 flex items-center gap-3';
    if(!isAlive)div.style.opacity='.5';
    div.innerHTML=`<div style="width:60px;height:60px;flex-shrink:0;background:${d.bg};border-radius:12px;display:flex;align-items:center;justify-content:center;cursor:pointer" onclick="showDetail(${JSON.stringify(JSON.stringify(m)).slice(1,-1)},${i},'party')">
      <svg width="52" height="52" viewBox="0 0 200 200">${d.draw()}</svg></div>
    <div class="flex-1 min-w-0">
      <div class="flex items-center gap-2 mb-1">
        <span class="font-black text-sm text-white">${mname(m)}</span>
        <span class="tbadge" style="background:${tc.bg};color:${tc.t}">${d.type.toUpperCase()}</span>
        <span class="sl">Lv.${m.lv}</span>
      </div>
      <div class="text-xs mb-1.5" style="color:#8af">${isAlive?'':'ひんし · '} HP ${m.hp}/${m.maxHp}</div>
      <div style="background:rgba(0,0,0,.3);border-radius:4px;height:5px;width:100%">
        <div class="hpbar ${hpCls(m)}" style="width:${Math.max(0,Math.round(hpPct(m)*100))}%;height:100%;border-radius:4px"></div>
      </div>
      <div style="background:rgba(0,0,0,.3);border-radius:2px;height:3px;width:100%;margin-top:3px">
        <div style="height:100%;background:#3b82f6;border-radius:2px;width:${xpPct(m)}%"></div>
      </div>
    </div>`;
    pc.appendChild(div);
  });
  const bc=document.getElementById('box-cards');bc.innerHTML='';
  if(!G.box.length){document.getElementById('box-empty').classList.remove('hidden');return}
  document.getElementById('box-empty').classList.add('hidden');
  G.box.forEach((m,i)=>{
    const d=M[m.sp];const tc=tcol(d.type);
    const div=document.createElement('div');div.className='card p-2.5 flex items-center gap-2.5';
    div.style.cursor='pointer';div.onclick=()=>showDetailFromBox(m,i);
    div.innerHTML=`<div style="width:44px;height:44px;flex-shrink:0;background:${d.bg};border-radius:10px;display:flex;align-items:center;justify-content:center"><svg width="38" height="38" viewBox="0 0 200 200">${d.draw()}</svg></div>
    <div class="flex-1 min-w-0"><div class="flex items-center gap-1.5"><span class="font-black text-xs text-white">${mname(m)}</span><span class="tbadge" style="background:${tc.bg};color:${tc.t}">${d.type.toUpperCase()}</span><span class="sl">Lv.${m.lv}</span></div>
    <div class="text-xs mt-0.5" style="color:#668">HP ${m.hp}/${m.maxHp}</div></div>`;
    bc.appendChild(div);
  });
}
function showDetailFromBox(m,i){showDetailFull(m,i,'box')}
function showDetail(mStr,i,src){try{const m=JSON.parse(mStr);showDetailFull(m,i,src)}catch(e){}}
function showDetailFull(m,idx,src){
  const d=M[m.sp];const tc=tcol(d.type);
  const body=document.getElementById('detail-body');
  body.innerHTML=`<div style="background:${d.bg};padding:0 0 14px;text-align:center">
    <div id="mr3d-view-wrap" aria-label="3Dモデルビューア"><div id="mr3d-view-hint">ドラッグで回転</div></div>
    <div class="evo-chips" id="evo-chips"></div>
    <div class="font-black text-lg mt-2 text-gray-900">${mname(m)}</div>
    <div style="font-size:8px;font-weight:900;letter-spacing:.15em;color:#888;margin-top:2px">${d.name.toUpperCase()} · ${d.desc}</div>
  </div>
  <div class="p-4 space-y-3">
    <div class="flex items-center gap-2 flex-wrap">
      <span class="tbadge" style="background:${tc.bg};color:${tc.t}">${d.type.toUpperCase()}</span>
      <span class="sl">Lv.${m.lv}</span>
      <span class="sl">EXP ${m.exp-expForLv(m.lv)} / ${expNeeded(m.lv)}</span>
    </div>
    <div class="bg-gray-50 rounded-2xl p-3 space-y-1.5 text-sm text-gray-800">
      <div class="flex justify-between"><span class="text-gray-500">HP</span><span class="font-bold">${m.hp} / ${m.maxHp}</span></div>
      <div class="flex justify-between"><span class="text-gray-500">こうげき</span><span class="font-bold">${m.atk}</span></div>
      <div class="flex justify-between"><span class="text-gray-500">ぼうぎょ</span><span class="font-bold">${m.def}</span></div>
      <div class="flex justify-between"><span class="text-gray-500">すばやさ</span><span class="font-bold">${m.spd}</span></div>
      ${m.status?`<div class="flex justify-between"><span class="text-gray-500">じょうたい</span><span class="font-bold text-indigo-600">${m.status}</span></div>`:''}
      ${M[m.sp].evolveAt?`<div class="flex justify-between"><span class="text-gray-500">進化</span><span class="font-bold">Lv.${M[m.sp].evolveAt}で${M[M[m.sp].evolveTo]?.name||'?'}に</span></div>`:''}
      <div class="flex justify-between"><span class="text-gray-500">進化チェーン</span><span class="font-bold">${evoChain(m.sp).map(k=>M[k].name).join(' → ')}</span></div>
    </div>
    <div>
      <div class="sl mb-2">これから覚える技</div>
      <div class="space-y-1.5">${(()=>{const fut=(LEARN[m.sp]||[]).filter(([l,id])=>l>m.lv&&!m.moves.some(mv=>mv.id===id));return fut.length?fut.map(([l,id])=>{const md=MV[id];const tc3=tcol(md.type);return`<div class="flex items-center gap-2 bg-gray-50 rounded-xl p-2.5" style="opacity:.75"><span style="font-size:16px">${md.emoji}</span><div class="flex-1 min-w-0"><div class="font-bold text-sm text-gray-800">${md.name}</div><div style="font-size:9px;color:#aaa">${md.desc}</div></div><span class="tbadge" style="background:${tc3.bg};color:${tc3.t}">${md.type.toUpperCase()}</span><span class="sl">Lv.${l}</span></div>`}).join(''):'<div class="text-xs text-gray-400">なし（全て習得済み）</div>'})()}</div>
    </div>
    <div>
      <div class="sl mb-2">わざ</div>
      <div class="space-y-1.5">${m.moves.map(mv=>{const md=MV[mv.id];const tc2=tcol(md.type);return`<div class="flex items-center gap-2 bg-gray-50 rounded-xl p-2.5"><span style="font-size:16px">${md.emoji}</span><div class="flex-1 min-w-0"><div class="font-bold text-sm text-gray-800">${md.name}</div><div style="font-size:9px;color:#aaa">${md.desc}</div></div><span class="tbadge" style="background:${tc2.bg};color:${tc2.t}">${md.type.toUpperCase()}</span><span class="sl">${mv.pp}/${mv.maxPp}</span></div>`}).join('')}</div>
    </div>
    ${src==='box'?`<button onclick="moveToParty(${idx})" class="w-full py-3 bg-blue-500 text-white rounded-2xl font-bold text-sm bbtn mt-1">パーティに加える</button>`:''}
    ${src==='party'&&G.party.length>1?`<button onclick="moveToBox(${idx})" class="w-full py-3 bg-gray-200 text-gray-700 rounded-2xl font-bold text-sm bbtn mt-1">ボックスへ送る</button>`:''}
  </div>`;
  document.getElementById('ov-detail').classList.remove('hidden');document.getElementById('ov-detail').classList.add('flex');
}
function closeDetail(){document.getElementById('ov-detail').classList.add('hidden');document.getElementById('ov-detail').classList.remove('flex')}
function moveToParty(idx){
  if(G.party.length>=6){showToast('パーティがいっぱい！');return}
  const m=G.box.splice(idx,1)[0];G.party.push(m);save();closeDetail();renderParty();
}
function moveToBox(idx){
  const m=G.party.splice(idx,1)[0];G.box.push(m);save();closeDetail();renderParty();
}
// DEX
/* 進化チェーン（例: パフモ → フラッフィア → セレスティア）を返す */
function evoChain(sp){
  const prev={};Object.keys(M).forEach(k=>{if(M[k].evolveTo)prev[M[k].evolveTo]=k});
  let root=sp;while(prev[root])root=prev[root];
  const chain=[root];let cur=root;
  while(M[cur]&&M[cur].evolveTo){cur=M[cur].evolveTo;chain.push(cur)}
  return chain;
}
function renderDex(){
  const total=Object.keys(M).filter(k=>k!=='egg').length;
  const caughtPct=Math.round(G.caught.length/total*100);
  document.getElementById('dex-count').textContent=`発見 ${G.seen.length} / 捕獲 ${G.caught.length} / ${total}（完成率 ${caughtPct}%）${caughtPct>=100?' 👑コンプリート！':''}`;
  const sb=document.getElementById('dex-seen-bar');if(sb)sb.style.width=Math.round(G.seen.length/total*100)+'%';
  const cb=document.getElementById('dex-caught-bar');if(cb)cb.style.width=Math.round(G.caught.length/total*100)+'%';
  const list=document.getElementById('dex-list');list.innerHTML='';
  Object.keys(M).filter(k=>k!=='egg').forEach(sp=>{
    const seen=G.seen.includes(sp);const caught=G.caught.includes(sp);const d=M[sp];const tc=tcol(d.type);
    const div=document.createElement('div');div.className='card p-3 flex items-center gap-3'+(seen?' dex-seen':'');
    div.onclick=()=>{if(window.showDexDetail)showDexDetail(sp)};
    if(seen){
      div.innerHTML=`<div style="width:52px;height:52px;flex-shrink:0;background:${d.bg};border-radius:10px;display:flex;align-items:center;justify-content:center"><svg width="46" height="46" viewBox="0 0 200 200">${d.draw()}</svg></div>
      <div class="flex-1 min-w-0"><div class="flex items-center gap-1.5 mb-0.5"><span class="font-black text-sm text-white">${d.name}</span><span class="tbadge" style="background:${tc.bg};color:${tc.t}">${d.type.toUpperCase()}</span>${caught?'<span class="tbadge" style="background:#22c55e;color:#fff">✓ 捕獲</span>':''}</div><div class="text-xs" style="color:#668">${d.desc}</div><div class="text-xs mt-0.5" style="color:#557">${evoChain(sp).map(k=>M[k].name).join(' → ')}</div></div>`;
    } else {
      div.innerHTML=`<div style="width:52px;height:52px;flex-shrink:0;background:#1a2535;border-radius:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden"><svg width="46" height="46" viewBox="0 0 200 200" style="filter:brightness(0);opacity:.6">${d.draw()}</svg></div>
      <div class="flex-1"><div class="font-bold text-sm" style="color:#8899aa">？？？</div><div class="text-xs" style="color:#7d8aa5">みつけていない（シルエット）</div></div>`;
    }
    list.appendChild(div);
  });
}
// BAG
function renderBag(){
  document.getElementById('bag-money').textContent=(G.money||0).toLocaleString();
  const orbsEl=document.getElementById('bag-orbs');orbsEl.innerHTML='';
  const balls=[['orbs','orb'],['goodOrbs','goodOrb'],['superOrbs','superOrb']];
  balls.forEach(([gKey,id])=>{
    const cnt=G[gKey]||0;if(!cnt)return;
    const def=ITEMS_DEF[id];
    const div=document.createElement('div');div.className='card p-3 flex items-center gap-3';
    div.innerHTML=`<span style="font-size:28px">${def.emoji}</span><div class="flex-1"><div class="font-black text-sm text-white">${def.name}</div><div class="text-xs" style="color:#668">${def.desc}</div></div><span class="font-black text-lg text-white">×${cnt}</span>`;
    orbsEl.appendChild(div);
  });
  const itemsEl=document.getElementById('bag-items');itemsEl.innerHTML='';
  const allItems=Object.entries(G.items||{}).filter(([id,cnt])=>cnt>0&&ITEMS_DEF[id]);
  document.getElementById('bag-empty').classList.toggle('hidden',allItems.length>0);
  allItems.forEach(([id,cnt])=>{
    const def=ITEMS_DEF[id];if(!def)return;
    const div=document.createElement('div');div.className='card p-3 flex items-center gap-3';
    /* 回復・状態異常系はフィールド（バッグ画面）からも使えるようにする。
       従来は表示専用のカードで、使用経路がバトル中の onItem() しか無かった */
    const usable=def.type==='heal'||def.type==='status';
    if(usable){div.style.cursor='pointer';div.onclick=()=>useFieldItem(id)}
    div.innerHTML=`<span style="font-size:28px">${def.emoji}</span><div class="flex-1"><div class="font-black text-sm text-white">${def.name}</div><div class="text-xs" style="color:#668">${def.desc}</div></div>${usable?'<span class="tbadge" style="background:#2a6acc;color:#fff">使う ›</span>':''}<span class="font-black text-lg text-white">×${cnt}</span>`;
    itemsEl.appendChild(div);
  });
}
/* フィールドでのどうぐ使用: 対象にできるか（満タン・ひんし・状態異常の有無） */
function fieldItemTargetOk(def,m){
  if(!def||!m)return false;
  if(def.healHp==='revive')return !alive(m);
  if(def.type==='heal')return alive(m)&&m.hp<m.maxHp;
  if(def.type==='status'){if(!m.status)return false;const c=def.cureStatus||[];return c.includes('all')||c.includes(m.status)}
  return false;
}
function useFieldItem(id){
  const def=ITEMS_DEF[id];if(!def||(G.items[id]||0)<=0)return;
  if(curScreen==='sc-battle')return; /* バトル中は従来どおり onItem() 経由 */
  if(!G.party.some(m=>fieldItemTargetOk(def,m))){
    showToast(def.healHp==='revive'?'ひんしのモンスターがいない':def.type==='status'?'治せる状態異常がない':'みんなHPは まんたんだ！');
    return;
  }
  showDialog(def.emoji,def.name,'だれに使いますか？','キャンセル',null);
  const msgEl=document.getElementById('dlg-msg');msgEl.innerHTML='';
  const container=document.createElement('div');container.className='space-y-2 mb-4 text-left';
  G.party.forEach((m,i)=>{
    const ok=fieldItemTargetOk(def,m);
    const btn=document.createElement('button');
    btn.className='w-full flex items-center gap-3 p-3 rounded-xl bbtn'+(ok?'':' opacity-40 pointer-events-none');
    btn.style.cssText='background:rgba(0,0,0,.06);border:1px solid #eee;font-size:13px;font-weight:700;color:#111';
    btn.innerHTML=`<div class="flex-1 text-left"><div>${mname(m)} <span style="font-size:11px;color:#888">Lv.${m.lv}</span></div><div style="font-size:11px;color:#888">HP ${m.hp}/${m.maxHp}${m.status?' · 状態異常あり':''}${alive(m)?'':' · ひんし'}</div></div>`;
    if(ok)btn.onclick=()=>{
      document.getElementById('ov-dlg').classList.add('hidden');
      document.getElementById('ov-dlg').classList.remove('flex');
      applyFieldItem(id,i);
    };
    container.appendChild(btn);
  });
  msgEl.appendChild(container);
}
function applyFieldItem(id,idx){
  const def=ITEMS_DEF[id];const m=G.party[idx];
  if(!def||!m||(G.items[id]||0)<=0||!fieldItemTargetOk(def,m))return;
  let msg='';
  if(def.healHp==='revive'){m.hp=Math.floor(m.maxHp/2);msg=`${mname(m)}が 復活した！`}
  else if(def.type==='heal'){const old=m.hp;m.hp=Math.min(m.maxHp,m.hp+(def.healHp||0));msg=`${mname(m)}の HPが ${m.hp-old} 回復した！`}
  else{m.status=null;msg=`${mname(m)}の 状態異常が治った！`}
  G.items[id]--;if(G.items[id]<=0)delete G.items[id];
  save();sfx('heal');showToast(msg);renderBag();
}
// SHOP
function openShop(shopId){
  curShopId=shopId;
  document.getElementById('shop-money').textContent=(G.money||0).toLocaleString();
  const list=document.getElementById('shop-list');list.innerHTML='';
  (SHOP_STOCKS[shopId]||[]).forEach(id=>{
    const def=ITEMS_DEF[id];if(!def)return;
    const btn=document.createElement('button');
    btn.className='w-full flex items-center gap-3 p-3 rounded-xl bbtn';
    btn.style.cssText='background:rgba(0,0,0,.06);border:1px solid #e5e7eb;font-size:13px;font-weight:700;color:#111';
    btn.innerHTML=`<span style="font-size:24px">${def.emoji}</span><div class="flex-1 text-left"><div>${def.name}</div><div style="font-size:11px;color:#888">${def.desc}</div></div><span style="color:#ef4444;font-weight:900">¥${def.price}</span>`;
    btn.onclick=()=>buyItem(id,def);
    list.appendChild(btn);
  });
  document.getElementById('ov-shop').classList.remove('hidden');document.getElementById('ov-shop').classList.add('flex');
}
function buyItem(id,def){
  if((G.money||0)<def.price){showToast('お金が足りない！');return}
  G.money-=def.price;
  if(def.type==='ball'){
    if(id==='orb')G.orbs=(G.orbs||0)+1;
    else if(id==='goodOrb')G.goodOrbs=(G.goodOrbs||0)+1;
    else if(id==='superOrb')G.superOrbs=(G.superOrbs||0)+1;
  } else {G.items=G.items||{};G.items[id]=(G.items[id]||0)+1}
  save();sfx('buy');
  document.getElementById('shop-money').textContent=(G.money||0).toLocaleString();
  showToast(`${def.name}を\n買った！`);
}
function closeShop(){document.getElementById('ov-shop').classList.add('hidden');document.getElementById('ov-shop').classList.remove('flex')}
// DIALOG
/* 挑戦系ダイアログ（バトル開始！/挑戦する！）は「やめる」で閉じられるようにする。
   以前はボタン1つだけで、押すと必ずバトルが始まり、見送る手段がなかった。 */
let dlgCancelable=false;
function showDialog(emoji,name,msg,btnLabel,cb){
  dlgCb=cb;
  dlgCancelable=!!cb&&(btnLabel==='バトル開始！'||btnLabel==='挑戦する！');
  document.getElementById('dlg-emoji').textContent=emoji;
  document.getElementById('dlg-name').textContent=name;
  document.getElementById('dlg-msg').textContent=msg;
  document.getElementById('dlg-btn').textContent=btnLabel||'OK';
  document.getElementById('dlg-cancel').classList.toggle('hidden',!dlgCancelable);
  if(!cb){document.getElementById('dlg-btn').onclick=()=>{document.getElementById('ov-dlg').classList.add('hidden');document.getElementById('ov-dlg').classList.remove('flex')}}
  else{document.getElementById('dlg-btn').onclick=closeDlg}
  document.getElementById('ov-dlg').classList.remove('hidden');document.getElementById('ov-dlg').classList.add('flex');
}
function closeDlg(){
  document.getElementById('ov-dlg').classList.add('hidden');document.getElementById('ov-dlg').classList.remove('flex');
  if(dlgCb){const f=dlgCb;dlgCb=null;f()}
}
/* バトルを見送って閉じる（コールバックは実行しない） */
function cancelDlg(){
  if(!dlgCancelable)return;
  dlgCb=null;dlgCancelable=false;
  document.getElementById('ov-dlg').classList.add('hidden');document.getElementById('ov-dlg').classList.remove('flex');
}
document.addEventListener('keydown',e=>{
  if (window.PWInput?.blocked(e)) return;
  if(e.key==='Escape')cancelDlg();
});
document.getElementById('ov-dlg').addEventListener('click',e=>{
  if(e.target===e.currentTarget)cancelDlg();
});
// UTILS
let msgTimer=null,msgFull='';
function setMsg(t){
  msgFull=t;const el=document.getElementById('btl-msg');if(!el)return;
  if(msgTimer){clearInterval(msgTimer);msgTimer=null}
  el.classList.add('msg-cursor');
  let i=0;el.textContent='';
  const step=SETTINGS.speed===2?2:1,iv=SETTINGS.speed===2?10:17;
  msgTimer=setInterval(()=>{i+=step;el.textContent=t.slice(0,i);if(i>=t.length){clearInterval(msgTimer);msgTimer=null;el.classList.remove('msg-cursor')}},iv);
}
function completeMsg(){
  if(msgTimer){clearInterval(msgTimer);msgTimer=null;const el=document.getElementById('btl-msg');if(el){el.textContent=msgFull;el.classList.remove('msg-cursor')}}
}
function showToast(m){
  const t=document.createElement('div');
  t.className='toast-pop fixed top-1/2 left-1/2 text-white px-8 py-4 rounded-3xl font-black z-50 text-sm text-center max-w-xs';
  t.style.cssText='background:rgba(0,0,0,.9);white-space:pre-line;border:1px solid rgba(74,174,255,.3)';
  t.textContent=m;document.body.appendChild(t);setTimeout(()=>t.remove(),2200);
}
function spawnConfetti(){
  const cols=['#3b82f6','#ef4444','#22c55e','#f59e0b','#a855f7','#ec4899','#06b6d4','#ffd700'];
  for(let i=0;i<80;i++){
    const el=document.createElement('div');el.className='confetti';
    el.style.left=(Math.random()*105)+'vw';el.style.top=(-10-Math.random()*50)+'px';
    el.style.backgroundColor=cols[Math.floor(Math.random()*cols.length)];
    el.style.animationDuration=(2+Math.random()*2.8)+'s';el.style.animationDelay=(Math.random()*.9)+'s';
    el.style.setProperty('--rot',(Math.random()*1440-720)+'deg');
    const d=6+Math.random()*8;el.style.width=d+'px';el.style.height=d+'px';el.style.borderRadius='2px';
    document.body.appendChild(el);setTimeout(()=>el.remove(),5500);
  }
}
function spawnConfettiEl(parentId){
  const parent=document.getElementById(parentId);if(!parent)return;
  const cols=['#ffd700','#fff','#4af','#fa0','#f4f'];
  for(let i=0;i<60;i++){
    const el=document.createElement('div');
    el.style.cssText=`position:absolute;left:${Math.random()*100}%;top:${Math.random()*100}%;width:${2+Math.random()*4}px;height:${2+Math.random()*4}px;background:${cols[Math.floor(Math.random()*cols.length)]};border-radius:50%;opacity:${.3+Math.random()*.7};animation:confetti-fall ${2+Math.random()*3}s ${Math.random()}s linear forwards`;
    el.style.setProperty('--rot',(Math.random()*720)+'deg');
    parent.appendChild(el);
  }
}
/* ---- 実績（モンスターライズ1作目から移植） ---- */
const ACH=[
 {id:'catch1',emoji:'🔮',name:'はじめての捕獲',desc:'モンスターを1匹捕まえた',test:G=>!!(G.flags&&G.flags.firstCatch)},
 {id:'seen10',emoji:'👀',name:'観察者',desc:'10種類のモンスターと出会った',test:G=>(G.seen||[]).length>=10},
 {id:'catch10',emoji:'🎯',name:'ハンター',desc:'10種類のモンスターを捕獲した',test:G=>(G.caught||[]).length>=10},
 {id:'dexall',emoji:'📖',name:'モンスター博士',desc:'全種類のモンスターを捕獲した',test:G=>(G.caught||[]).length>=Object.keys(M).filter(k=>k!=='egg').length},
 {id:'badge1',emoji:'🏅',name:'初バッジ',desc:'ジムバッジを1つ手に入れた',test:G=>(G.badges||[]).length>=1},
 {id:'badge5',emoji:'🎖️',name:'バッジマスター',desc:'ジムバッジを5つ集めた',test:G=>(G.badges||[]).length>=5},
 {id:'evo1',emoji:'🦋',name:'進化の瞬間',desc:'モンスターを進化させた',test:G=>!!(G.flags&&G.flags.evolved)},
 {id:'lv50',emoji:'💪',name:'つわもの',desc:'Lv.50以上のモンスターを育てた',test:G=>[...(G.party||[]),...(G.box||[])].some(m=>m.lv>=50)},
 {id:'rich',emoji:'💰',name:'お金持ち',desc:'所持金が¥10,000以上になった',test:G=>(G.money||0)>=10000},
 {id:'champ',emoji:'👑',name:'チャンピオン',desc:'四傑とチャンピオンを倒した',test:G=>(G.e4Progress||0)>=ELITE_FOUR.length},
];
function checkAch(){
  try{
    G.ach=Array.isArray(G.ach)?G.ach:[];
    ACH.forEach(a=>{if(!G.ach.includes(a.id)&&a.test(G)){G.ach.push(a.id);save();showToast(`🏆 実績解除！\n${a.emoji} ${a.name}`);sfx('ach')}});
  }catch(e){}
}
function openAch(){
  G.ach=Array.isArray(G.ach)?G.ach:[];
  document.getElementById('ach-count').textContent=`${G.ach.length} / ${ACH.length} 解除`;
  const list=document.getElementById('ach-list');list.innerHTML='';
  ACH.forEach(a=>{
    const un=G.ach.includes(a.id);
    const div=document.createElement('div');div.className='flex items-center gap-3 p-3 rounded-xl';
    div.style.cssText=un?'background:rgba(255,196,42,.14);border:1px solid #f8c42a':'background:rgba(0,0,0,.05);border:1px solid #e5e7eb;opacity:.75';
    div.innerHTML=`<span style="font-size:24px">${un?a.emoji:'🔒'}</span><div class="flex-1 text-left"><div style="font-size:13px;font-weight:800;color:#111">${a.name}</div><div style="font-size:11px;color:#888">${a.desc}</div></div>${un?'<span style="color:#d97706;font-weight:900">✓</span>':''}`;
    list.appendChild(div);
  });
  document.getElementById('ov-ach').classList.remove('hidden');document.getElementById('ov-ach').classList.add('flex');
}
function closeAch(){document.getElementById('ov-ach').classList.add('hidden');document.getElementById('ov-ach').classList.remove('flex')}

/* ============================================================
   オンライン対戦（PeerJS / WebRTC P2P）— ストーリーとは独立した専用モード
   ホスト権威のターン制バトル: 両者 Lv.50・3体編成。
   毎ターン両者が技/交代を選択し、ホストが既存の計算
   （calcDmg / applyEff / 命中acc / タイプ相性）で解決して
   結果の全状態 {t:'state'} を配信する。セーブデータには一切触れない。
   ============================================================ */
const OV_PREFIX = 'playweb-r2-';
const OV_LV = 50;
const OV_PEER_OPTS = { config: { iceServers: [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
] } };
const OV_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; /* I,O,0,1 を除外 */
const OV_SPECIES = Object.keys(M).filter(k => k !== 'egg');
function ovGenCode(){ let c=''; for (let i=0;i<6;i++) c += OV_CODE_CHARS[(Math.random()*OV_CODE_CHARS.length)|0]; return c; }
function ovPeerAvailable(){ return typeof window.Peer !== 'undefined'; }
const ovEl = id => document.getElementById(id);

let ovPeer=null, ovConn=null, ovIsHost=false, ovRoomCode='', ovClosing=false;
let ovPhase='idle';           /* idle | lobby | select | battle */
let ovSel=[];                 /* 編成画面で選択中の種族ID */
let ovHostTeam=null, ovGuestTeam=null, ovOppTeamReady=false, ovConfirmed=false;
let ovB=null;                 /* バトル全状態（ホストが正・ゲストは受信コピー） */
let ovView=null;              /* 画面表示中の状態（演出再生用） */
let ovMySide=0;               /* 0=ホスト / 1=ゲスト */
let ovMyPick=null, ovOppPick=null, ovSwitchPicks=null, ovLocalSwitchPick=null;
let ovPlaying=false, ovReconnecting=false;
let ovMatchRecorded=false; /* フレンド戦績への二重記録防止（試合ごとにリセット） */
let ovHeartbeatTimer=null, ovRetryTimer=null, ovDcTimer=null, ovConnTimer=null;

function ovSetStatus(html){ const e=ovEl('ov-status'); if(e) e.innerHTML=html; }
function ovSetSelStatus(html){ const e=ovEl('ov-sel-status'); if(e) e.innerHTML=html; }
function ovSend(obj){ if (ovConn && ovConn.open){ try{ ovConn.send(obj); }catch(e){} } }
function ovStartHeartbeat(){ ovStopHeartbeat(); ovHeartbeatTimer=setInterval(()=>ovSend({t:'ping'}), 8000); }
function ovStopHeartbeat(){ if (ovHeartbeatTimer) clearInterval(ovHeartbeatTimer); ovHeartbeatTimer=null; }
function ovArmTimer(msg){
  ovDisarmTimer();
  ovConnTimer=setTimeout(()=>{ if (ovPhase==='lobby') ovSetStatus('<span class="ov-err">'+msg+'</span>'); }, 25000);
}
function ovDisarmTimer(){ if (ovConnTimer) clearTimeout(ovConnTimer); ovConnTimer=null; }
function ovSnapshot(){ return JSON.parse(JSON.stringify(ovB)); }
function ovSideLabel(s){ return s===0 ? 'ホスト' : 'ゲスト'; }

function openOnline(){
  if (window.PWSolo) return; /* ソロモードではオンライン対戦不可 */
  showScreen('sc-online');
  ovEl('ov-lobby').classList.remove('hidden');
  ovEl('ov-select').classList.add('hidden');
  if (!ovPeerAvailable()) ovSetStatus('<span class="ov-err">オンライン機能を読み込めませんでした。通信環境を確認してください。</span>');
}
function ovTeardown(){
  ovClosing=true;
  window.PW_ROOM_CODE='';
  ovStopHeartbeat();
  clearTimeout(ovRetryTimer); clearTimeout(ovDcTimer); ovDisarmTimer();
  try{ if (ovConn) ovConn.close(); }catch(e){}
  try{ if (ovPeer) ovPeer.destroy(); }catch(e){}
  ovConn=null; ovPeer=null; ovReconnecting=false;
  /* 表示側のコードも消す（friends.js の detectRoomCode は非表示でも拾う） */
  const rcEl=document.getElementById('ov-room-code'); if(rcEl) rcEl.textContent='';
}
function ovLeaveToTitle(){
  ovTeardown();
  ovPhase='idle'; ovB=null; ovView=null; ovMyPick=null; ovOppPick=null; ovLocalSwitchPick=null;
  ovHostTeam=null; ovGuestTeam=null; ovConfirmed=false; ovSel=[];
  const r=ovEl('ov-result'); r.classList.add('hidden'); r.classList.remove('flex');
  /* バトル画面のメニューをストーリー用に戻す */
  ovEl('menu-online').classList.add('hidden');
  ovEl('menu-moves').classList.add('hidden');
  ovEl('menu-switch').classList.add('hidden');
  ovEl('menu-main').classList.remove('hidden');
  ovEl('ov-lobby').classList.remove('hidden');
  ovEl('ov-select').classList.add('hidden');
  
  ovSetStatus('対戦・協力はゲーセンで『募集して座る』か、募集中の台に『参加する』で始まります。');
  BT=null;
  showScreen('sc-title');
}
function ovCopyCode(){
  const done=()=>showToast('コードをコピーしました');
  if (navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(ovRoomCode).then(done).catch(()=>showToast('コード: '+ovRoomCode));
  } else showToast('コード: '+ovRoomCode);
}

/* ── 部屋作成 / 参加 ── */
function ovHostRoom(codeArg){
  if (window.PWSolo) return; /* ソロモードではオンライン対戦不可 */
  if (!ovPeerAvailable()){ ovSetStatus('<span class="ov-err">オンライン機能を読み込めませんでした。通信環境を確認してください。</span>'); return; }
  ovTeardown(); ovClosing=false;
  ovIsHost=true; ovMySide=0; ovPhase='lobby';
  ovRoomCode=(typeof codeArg==='string'&&codeArg.length===6)?codeArg.toUpperCase():ovGenCode();
  /* PW_ROOM_CODE は Peer が実際に open してから立てる。先に立てると、登録が
     済んでいない部屋のコードを friends.js が拾って招待してしまう */
  ovSetStatus('部屋を作成中…');
  try{ ovPeer=new Peer(OV_PREFIX+ovRoomCode, OV_PEER_OPTS); }
  catch(e){ ovSetStatus('<span class="ov-err">接続の作成に失敗しました。</span>'); return; }
  const hostPeer=ovPeer; let hostOpened=false;
  setTimeout(()=>{
    if(ovPeer===hostPeer && !hostOpened){
      ovTeardown(); ovClosing=false; ovPhase='idle';
      ovSetStatus('<span class="ov-err">接続を確立できませんでした（部屋の作成がタイムアウトしました）。通信環境を確認してもう一度お試しください。</span>');
    }
  },15000);
  ovPeer.on('open', ()=>{
    hostOpened=true;
    window.PW_ROOM_CODE=ovRoomCode; /* friends.js の detectRoomCode() が確実に拾えるよう公開 */

    ovSetStatus('相手の参加を待っています…');
  });
  ovPeer.on('connection', c=>{
    ovSetupConn(c);
    if (ovReconnecting) ovSetStatus('相手が再接続しています…');
    ovArmTimer('相手との接続を確立できませんでした。相手にもう一度参加してもらうか、ネットワーク環境を変えてお試しください。');
  });
  ovPeer.on('error', err=>{
    if (err && err.type==='unavailable-id'){ if ((ovHostRoom._pwRetry=(ovHostRoom._pwRetry||0)+1)<=8){ setTimeout(()=>ovHostRoom(codeArg),800); } else ovSetStatus('<span class="ov-err">接続できませんでした。ゲーセンからもう一度お試しください。</span>'); }
    else if (ovPhase==='lobby') ovSetStatus('<span class="ov-err">接続エラーが発生しました。</span>');
  });
  ovPeer.on('disconnected', ()=>{ try{ ovPeer.reconnect(); }catch(e){} });
}
function ovJoinRoom(codeArg){
  if (window.PWSolo) return; /* ソロモードではオンライン対戦不可 */
  if (!ovPeerAvailable()){ ovSetStatus('<span class="ov-err">オンライン機能を読み込めませんでした。通信環境を確認してください。</span>'); return; }
  const code=((typeof codeArg==='string'&&codeArg)?codeArg:'').trim().toUpperCase();
  if (code.length!==6){ ovSetStatus('<span class="ov-err">接続できませんでした。ゲーセンからもう一度お試しください。</span>'); return; }
  ovTeardown(); ovClosing=false;
  ovIsHost=false; ovMySide=1; ovPhase='lobby'; ovRoomCode=code;
  ovSetStatus('接続中…');
  try{ ovPeer=new Peer(undefined, OV_PEER_OPTS); }
  catch(e){ ovSetStatus('<span class="ov-err">接続の作成に失敗しました。</span>'); return; }
  const joinPeer=ovPeer;
  const joinDeadline=Date.now()+20000;
  let joinPeerOpen=false, joinConnOpen=false;
  const tryJoinConnect=()=>{
    ovArmTimer('接続を確立できませんでした。ネットワーク環境を変えてもう一度お試しください。');
    const c=ovPeer.connect(OV_PREFIX+code, {reliable:true});
    ovSetupConn(c);
    c.on('open', ()=>{
      joinConnOpen=true;
      ovSend({t:'hello'});
      ovSetStatus('接続しました！チーム編成の開始を待っています…');
    });
  };
  ovPeer.on('open', ()=>{ joinPeerOpen=true; tryJoinConnect(); });
  /* ゲスト側 Peer の 'open' 自体が来ない場合も固まらないようにする */
  setTimeout(()=>{
    if(ovPeer===joinPeer && !joinPeerOpen){
      ovTeardown(); ovClosing=false; ovPhase='idle';
      ovSetStatus('<span class="ov-err">接続を確立できませんでした（タイムアウト）。通信環境を確認してもう一度お試しください。</span>');
    }
  },15000);
  ovPeer.on('error', err=>{
    if (err && err.type==='peer-unavailable'){
      /* ホストの Peer 登録が間に合っていないだけのことがあるため即失敗にせず、
         同じ Peer から最大20秒ほど再接続を試みてから失敗にする */
      if(!joinConnOpen && Date.now()<joinDeadline){
        ovSetStatus('接続中…（部屋を探しています）');
        setTimeout(()=>{ if(ovPeer===joinPeer && !joinConnOpen) tryJoinConnect(); },1500);
        return;
      }
      ovSetStatus('<span class="ov-err">相手が見つかりませんでした。</span>');
    }
    else if (ovPhase==='lobby') ovSetStatus('<span class="ov-err">接続エラーが発生しました。</span>');
  });
}
/* ===== ゲーセン対戦の自動接続（PW_MATCH） =====
   ゲーセンで対戦/協力が成立して遷移してきた場合、決定的ルームコード
   PW_MATCH_CODE でホストは部屋作成・ゲストは自動参加する。
   PeerJS 読込（friends.js 経由）を最大約10秒待つ。ソロモードでは何もしない。 */
(function pwArcadeAutoJoin() {
  var m = window.PW_MATCH;
  if (!m || window.PWSolo) return;
  if (m.npc) { /* CPU対戦/協力NPCが無いのでソロ画面のまま */ return; }
  return; /* v246: ゲーセン対戦はGameSessionDO(末尾アダプタ)へ移行 */
  var code = window.PW_MATCH_CODE || m.code;
  if (!code) return;
  var tries = 0;
  function attempt() {
    if (true && typeof Peer === 'undefined') {
      if (window.PWFriends && PWFriends.ensurePeerLib) { try { PWFriends.ensurePeerLib(); } catch (e) {} }
      if (++tries <= 20) { setTimeout(attempt, 500); return; }
    }
    try { openOnline(); } catch (e) {}
    if (m.role === 'host') ovHostRoom(code); else ovJoinRoom(code);
  }
  function kick() { setTimeout(attempt, 300); }
  if (document.readyState === 'complete') kick();
  else window.addEventListener('load', kick);
})();
function ovSetupConn(c){
  ovConn=c;
  c.on('data', ovHandleData);
  c.on('close', ()=>{ if (ovConn===c) ovOnDisconnected(); });
  c.on('error', ()=>{ if (ovConn===c) ovOnDisconnected(); });
  c.on('open', ()=>{ ovStartHeartbeat(); });
  c.on('iceStateChanged', st=>{
    if (ovConn!==c) return;
    if ((st==='failed'||st==='disconnected') && ovPhase==='lobby'){
      ovDisarmTimer();
      ovSetStatus('<span class="ov-err">接続を確立できませんでした。ネットワーク環境を変えて（Wi-Fi／モバイル回線の切替など）もう一度お試しください。</span>');
    }
  });
}

/* ── 受信メッセージ処理（テストから直接呼べるよう関数として公開） ── */
function ovHandleData(msg){
  if (!msg || typeof msg!=='object') return;
  if (msg.t==='ping') return;
  if (msg.t==='hello'){
    if (!ovIsHost) return;
    // 再戦時にゲストの開始通知が先行しても、前の結果を再送しない。
    if (window.__pwSession && __pwSession.round>1 && ovB?.phase==='over' &&
        __pwSession.phase==='playing' && ovB.sessionRound!==__pwSession.round) {
      ovBackToSelect();
      return;
    }
    if (ovPhase==='battle' && ovB){
      /* 再接続: 現在の全状態を送って再開 */
      clearTimeout(ovDcTimer);
      ovReconnecting=false;
      ovStartHeartbeat();
      ovSend({t:'state', state:ovSnapshot(), events:[], resync:true});
      showToast('再接続しました！');
      if (curScreen==='sc-battle') ovUpdateMenu();
      return;
    }
    if (ovPhase==='select' && window.__pwSession){
      ovSend({t:'select',resume:true});
      if (ovHostTeam) ovSend({t:'teamReady'});
      return;
    }
    /* ロビー/編成フェーズ: 編成からやり直す */
    ovGuestTeam=null; ovOppTeamReady=false; ovConfirmed=false; ovHostTeam=null; ovSel=[];
    ovDisarmTimer();
    ovShowSelect();
    ovSend({t:'select'});
    return;
  }
  if (msg.t==='select'){
    if (ovIsHost || (msg.resume && ovPhase==='select')) return;
    if (ovB && ovB.phase==='over'){
      ovB=ovView=ovMyPick=ovOppPick=ovLocalSwitchPick=null;
      ovSel=[]; ovOppTeamReady=false;
      ovEl('ov-result').classList.add('hidden');
      ovEl('ov-result').classList.remove('flex');
    }
    ovDisarmTimer();
    ovReconnecting=false;
    clearTimeout(ovRetryTimer);
    ovConfirmed=false;
    ovShowSelect();
    return;
  }
  if (msg.t==='teamReady'){
    ovOppTeamReady=true;
    const e=ovEl('ov-opp-ready'); if(e) e.textContent='相手の準備ができました！';
    return;
  }
  if (msg.t==='team'){
    if (!ovIsHost) return;
    const team=msg.team;
    if (!Array.isArray(team) || team.length!==3 || team.some(sp=>!OV_SPECIES.includes(sp)) || new Set(team).size!==3){
      ovSend({t:'error', msg:'チーム編成が不正です'}); return;
    }
    ovGuestTeam=team.slice(); ovOppTeamReady=true;
    const e=ovEl('ov-opp-ready'); if(e) e.textContent='相手の準備ができました！';
    if (ovHostTeam) ovStartBattle();
    else ovSetSelStatus('相手の準備ができました。あなたの編成を決定してください。');
    return;
  }
  if (msg.t==='state'){
    if (ovIsHost) return;
    ovPhase='battle';
    ovDisarmTimer();
    ovReconnecting=false;
    clearTimeout(ovRetryTimer);
    ovStartHeartbeat();
    ovRenderBattle(msg.state, msg.resync ? [] : (msg.events||[]), !!msg.resync);
    return;
  }
  if (msg.t==='pick'){
    if (!ovIsHost || !ovB) return;
    if (ovB.phase==='switch'){
      const err=ovValidatePick(1, msg.pick);
      if (err){ ovSend({t:'error', msg:err}); return; }
      ovOnSwitchPick(1, msg.pick.idx);
      return;
    }
    if (ovB.phase!=='pick' || ovOppPick) return;
    const err=ovValidatePick(1, msg.pick);
    if (err){ ovSend({t:'error', msg:err}); return; }
    ovOppPick=msg.pick; ovB.picked[1]=true;
    if (ovMyPick) ovResolveTurn();
    return;
  }
  if (msg.t==='error'){
    showToast(msg.msg||'その操作はできません');
    if (ovB && ovB.phase==='switch') ovLocalSwitchPick=null; else ovMyPick=null;
    ovUpdateMenu();
    return;
  }
  if (msg.t==='rematch'){
    if (!ovIsHost) return;
    ovBackToSelect();
    return;
  }
}

/* ── チーム編成 ── */
function ovShowSelect(){
  ovPhase='select';
  ovMatchRecorded=false;
  showScreen('sc-online');
  ovEl('ov-lobby').classList.add('hidden');
  ovEl('ov-select').classList.remove('hidden');
  ovRenderSpGrid();
  ovRenderSelList();
  const e=ovEl('ov-opp-ready'); if(e) e.textContent = ovOppTeamReady ? '相手の準備ができました！' : '相手は編成中…';
  ovSetSelStatus('3体選んで「決定」を押してください。');
  ovEl('ov-confirm-btn').style.opacity='';
  ovEl('ov-confirm-btn').style.pointerEvents='';
  ovEl('ov-sp-grid').style.pointerEvents='';
}
function ovRenderSpGrid(){
  const grid=ovEl('ov-sp-grid'); grid.innerHTML='';
  OV_SPECIES.forEach(sp=>{
    const d=M[sp]; const tc=tcol(d.type);
    const card=document.createElement('div');
    card.className='sp-card'+(ovSel.includes(sp)?' sel':'');
    card.innerHTML=`<div style="height:52px;display:flex;align-items:center;justify-content:center"><svg width="52" height="52" viewBox="0 0 200 200">${d.draw()}</svg></div><div class="sp-name">${d.name}</div><span class="tbadge" style="background:${tc.bg};color:${tc.t}">${d.type.toUpperCase()}</span>`;
    card.onclick=()=>ovToggleSp(sp);
    grid.appendChild(card);
  });
}
function ovRenderSelList(){
  const list=ovEl('ov-sel-list'); list.innerHTML='';
  ovSel.forEach(sp=>{
    const d=M[sp];
    const chip=document.createElement('span');
    chip.className='ov-team-chip';
    chip.innerHTML=`<span style="width:26px;height:26px;border-radius:50%;background:${d.bg};display:inline-flex;align-items:center;justify-content:center;overflow:hidden"><svg width="24" height="24" viewBox="0 0 200 200">${d.draw()}</svg></span>${d.name}`;
    list.appendChild(chip);
  });
  if (!ovSel.length) list.innerHTML='<span style="font-size:11px;color:#667">まだ選んでいません</span>';
  ovEl('ov-sel-count').textContent=ovSel.length;
}
function ovToggleSp(sp){
  if (ovConfirmed) return;
  sfx('select');
  const i=ovSel.indexOf(sp);
  if (i>=0) ovSel.splice(i,1);
  else { if (ovSel.length>=3){ showToast('3体まで選べます'); return; } ovSel.push(sp); }
  ovRenderSpGrid(); ovRenderSelList();
}
function ovRandomTeam(){
  if (ovConfirmed) return;
  sfx('select');
  const pool=OV_SPECIES.slice();
  ovSel=[];
  while (ovSel.length<3){ ovSel.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]); }
  ovRenderSpGrid(); ovRenderSelList();
}
function ovConfirmTeam(){
  if (ovConfirmed) return;
  if (ovSel.length!==3){ showToast('3体選んでください'); return; }
  ovConfirmed=true;
  ovEl('ov-confirm-btn').style.opacity='.45';
  ovEl('ov-confirm-btn').style.pointerEvents='none';
  ovEl('ov-sp-grid').style.pointerEvents='none';
  sfx('select');
  if (ovIsHost){
    ovHostTeam=ovSel.slice();
    ovSend({t:'teamReady'});
    if (ovGuestTeam) ovStartBattle();
    else ovSetSelStatus('あなたの編成は決定！相手の編成を待っています…');
  } else {
    ovSend({t:'team', team:ovSel.slice()});
    ovSetSelStatus('編成を送信しました。対戦開始を待っています…');
  }
}

/* ── バトル構築（ホストのみ） ── */
function ovStartBattle(){
  ovMatchRecorded=false;
  const mk=sp=>makeMon(sp, OV_LV);
  ovB={ sessionRound:window.__pwSession?.round, turn:1, phase:'pick', needSwitch:[false,false], picked:[false,false], winner:null, reason:'',
    sides:[ {team:ovHostTeam.map(mk), active:0}, {team:ovGuestTeam.map(mk), active:0} ] };
  ovPhase='battle';
  ovMyPick=null; ovOppPick=null; ovSwitchPicks=null; ovLocalSwitchPick=null; ovView=null;
  const st=ovSnapshot();
  const events=[{k:'msg', side:0, line:'オンライン対戦スタート！\n'+mname(ovB.sides[0].team[0])+' vs '+mname(ovB.sides[1].team[0])}];
  ovSend({t:'state', state:st, events});
  ovRenderBattle(st, events, false);
}

/* ── バトル描画（ホスト/ゲスト共通: 自分側を 'p'、相手側を 'e' に割り当てる） ── */
function ovEnterBattleScreen(){
  showScreen('sc-battle');
  ovEl('menu-main').classList.add('hidden');
  ovEl('menu-moves').classList.add('hidden');
  ovEl('menu-switch').classList.add('hidden');
  ovEl('menu-online').classList.remove('hidden');
}
function ovSyncView(){
  if (!ovView) return;
  const mine=ovView.sides[ovMySide], opp=ovView.sides[1-ovMySide];
  BT={type:'online', player:mine.team[mine.active], enemy:opp.team[opp.active], playerIdx:mine.active};
  renderMon(BT.enemy,'e');
  renderMon(BT.player,'p');
}
async function ovRenderBattle(st, events, resync){
  if (!st || !Array.isArray(st.sides)) return;
  const prevTurn=ovB?ovB.turn:null, prevPhase=ovB?ovB.phase:null;
  ovB=st;
  if (resync){ ovMyPick=null; ovLocalSwitchPick=null; }
  else if (st.turn!==prevTurn || st.phase!==prevPhase){ ovMyPick=null; ovLocalSwitchPick=null; }
  if (st.phase!=='switch') ovLocalSwitchPick=null;
  const first = !ovView || curScreen!=='sc-battle';
  if (first || resync || !events || !events.length){
    ovView=JSON.parse(JSON.stringify(st));
    ovEnterBattleScreen();
    ovSyncView();
    if (first) battleEnter();
    if (events && events.length && first){ for (const ev of events){ setMsg(ev.line); await wait(650); } }
    if (resync) setMsg('再接続しました！\n対戦を続けます。');
    ovPlaying=false;
    ovUpdateMenu();
    if (st.phase==='over') ovShowResult();
    return;
  }
  ovPlaying=true;
  ovUpdateMenu();
  for (const ev of events){ await ovPlayEvent(ev); }
  ovView=JSON.parse(JSON.stringify(st));
  ovSyncView();
  ovPlaying=false;
  ovUpdateMenu();
  if (st.phase==='over') ovShowResult();
}
async function ovPlayEvent(ev){
  const mine = ev.side===ovMySide;
  const fromSide = mine?'p':'e', toSide = mine?'e':'p';
  if (ev.k==='switch'){
    ovView.sides[ev.side].active=ev.idx;
    ovSyncView();
    const w=ovEl(fromSide+'-wrap');
    if (w){ const cls=fromSide==='e'?'enter-e':'enter-p'; w.classList.remove('enter-e','enter-p'); void w.offsetWidth; w.classList.add(cls); setTimeout(()=>w.classList.remove(cls),500); }
    setMsg(ev.line);
    await wait(850);
    return;
  }
  if (ev.k==='atk'){
    const md=MV[ev.move];
    if (md) attackFx(fromSide, md.type, ev.move);
    setMsg(ev.line);
    await wait(280);
    if (ev.miss){ spawnDmg(toSide,'MISS','miss'); sfx('cancel'); }
    else if (ev.dmg>0){
      hitAnim(toSide);
      const tm=ovView.sides[ev.target].team[ovView.sides[ev.target].active];
      tm.hp=ev.hpAfter;
      updateHpBar(tm, toSide);
      spawnDmg(toSide, ev.dmg, ev.crit?'crit':'');
      sfx(ev.crit?'crit':ev.eff>1?'super':'hit');
      if (ev.crit) screenFx('crit'); else if (ev.eff>1) screenFx('supereff');
    } else { hitAnim(toSide); }
    await wait(950);
    return;
  }
  if (ev.k==='burn'){
    const tm=ovView.sides[ev.side].team[ovView.sides[ev.side].active];
    tm.hp=ev.hpAfter;
    updateHpBar(tm, fromSide);
    setMsg(ev.line);
    await wait(800);
    return;
  }
  if (ev.k==='faint'){
    faintFx(fromSide); sfx('faint');
    setMsg(ev.line);
    await wait(900);
    return;
  }
  setMsg(ev.line);
  await wait(850);
}

/* ── バトル中のメニュー ── */
function ovUpdateMenu(){
  const main=ovEl('ov-menu-main'), moves=ovEl('ov-menu-moves'), sw=ovEl('ov-menu-switch'), status=ovEl('ov-turn-status');
  if (!main) return;
  main.classList.add('hidden'); moves.classList.add('hidden'); sw.classList.add('hidden');
  status.textContent='';
  if (!ovB) return;
  if (window.__pwSession?.spectator){ status.textContent='観戦中 ・ ターン '+ovB.turn; return; }
  if (ovReconnecting){ status.textContent='接続が切れました。再接続を試みています…'; return; }
  if (ovPlaying) return;
  if (ovB.phase==='over'){ status.textContent='対戦終了'; return; }
  if (ovB.phase==='switch'){
    if (ovB.needSwitch && ovB.needSwitch[ovMySide] && ovLocalSwitchPick==null){
      ovRenderSwitchList(true);
      sw.classList.remove('hidden');
      status.textContent='モンスターが たおれた！つぎを えらぼう';
    } else status.textContent='相手がモンスターを選んでいます…';
    return;
  }
  const picked = ovMyPick || (ovB.picked && ovB.picked[ovMySide]);
  if (picked){ status.textContent='相手の選択を待っています…'; return; }
  main.classList.remove('hidden');
  status.textContent='ターン '+ovB.turn+' — わざか こうたいを えらぼう';
}
function ovShowMainMenu(){ ovUpdateMenu(); }
function ovShowMoves(){
  if (!ovB || ovB.phase!=='pick' || ovPlaying || ovReconnecting) return;
  sfx('select');
  ovRenderMoveBtns();
  ovEl('ov-menu-main').classList.add('hidden');
  ovEl('ov-menu-switch').classList.add('hidden');
  ovEl('ov-menu-moves').classList.remove('hidden');
}
function ovShowSwitch(){
  if (!ovB || ovB.phase!=='pick' || ovPlaying || ovReconnecting) return;
  sfx('select');
  ovRenderSwitchList(false);
  ovEl('ov-menu-main').classList.add('hidden');
  ovEl('ov-menu-moves').classList.add('hidden');
  ovEl('ov-menu-switch').classList.remove('hidden');
}
function ovRenderMoveBtns(){
  const mb=ovEl('ov-move-btns'); mb.innerHTML='';
  const mine=ovB.sides[ovMySide], opp=ovB.sides[1-ovMySide];
  const p=mine.team[mine.active], e=opp.team[opp.active];
  p.moves.forEach((mv,idx)=>{
    const d=MV[mv.id]; const tc=tcol(d.type); const out=mv.pp===0;
    const btn=document.createElement('button');
    btn.className='move-btn'+(out?' depleted':'');
    let effHtml='';
    if (d.power>0){
      const ef=typeEff(d.type, mtype(e));
      if (ef===0) effHtml='<span class="move-eff" style="color:#8ea6c8">✖ むこう</span>';
      else if (ef>1) effHtml='<span class="move-eff" style="color:#ffb02e">▲ こうか大</span>';
      else if (ef<1) effHtml='<span class="move-eff" style="color:#7d8aa5">▼ こうか小</span>';
    }
    const ppCls=mv.pp<=3&&mv.pp>0?' pp-low':'';
    btn.innerHTML=`<span style="font-size:18px">${d.emoji}</span><span style="font-size:10px">${d.name}</span><div class="flex items-center gap-1 mt-0.5"><span class="tbadge" style="background:${tc.bg};color:${tc.t}">${d.type.toUpperCase()}</span><span class="sl${ppCls}">PP ${mv.pp}/${mv.maxPp}</span></div><div class="sl" style="letter-spacing:.02em">威力 ${d.power||'—'} · 命中 ${d.acc}</div>${effHtml}`;
    if (!out) btn.onclick=()=>ovChooseMove(idx);
    mb.appendChild(btn);
  });
}
function ovRenderSwitchList(forced){
  const sl=ovEl('ov-switch-list'); sl.innerHTML='';
  ovEl('ov-switch-back').style.display = forced ? 'none' : '';
  const mine=ovB.sides[ovMySide];
  mine.team.forEach((m,i)=>{
    if (i===mine.active) return;
    const d=M[m.sp]; const tc=tcol(d.type); const off=!alive(m);
    const btn=document.createElement('button');
    btn.className='w-full bbtn flex items-center gap-3 p-3 rounded-2xl text-left card'+(off?' opacity-30 pointer-events-none':'');
    btn.innerHTML=`<div style="width:44px;height:44px;background:${d.bg};border-radius:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0"><svg width="40" height="40" viewBox="0 0 200 200">${d.draw()}</svg></div>
    <div class="flex-1 min-w-0"><div class="flex items-center gap-1.5 mb-0.5"><span class="font-black text-sm text-white">${mname(m)}</span><span class="tbadge" style="background:${tc.bg};color:${tc.t}">${d.type.toUpperCase()}</span></div><div class="sl">Lv.${m.lv} · HP ${m.hp}/${m.maxHp}</div></div>`;
    if (!off) btn.onclick=()=>ovChooseSwitch(i);
    sl.appendChild(btn);
  });
}
function ovChooseMove(idx){
  if (ovPlaying || ovReconnecting || !ovB || ovB.phase!=='pick' || ovMyPick) return;
  const pick={kind:'move', idx};
  ovMyPick=pick; sfx('select');
  if (ovIsHost){
    ovB.picked[0]=true;
    if (ovOppPick) ovResolveTurn(); else ovUpdateMenu();
  } else {
    ovSend({t:'pick', pick});
    ovUpdateMenu();
  }
}
function ovChooseSwitch(idx){
  if (ovPlaying || ovReconnecting || !ovB) return;
  if (ovB.phase==='switch'){
    if (!ovB.needSwitch[ovMySide] || ovLocalSwitchPick!=null) return;
    ovLocalSwitchPick=idx; sfx('select');
    if (ovIsHost) ovOnSwitchPick(0, idx);
    else ovSend({t:'pick', pick:{kind:'switch', idx, forced:true}});
    ovUpdateMenu();
    return;
  }
  if (ovB.phase!=='pick' || ovMyPick) return;
  const pick={kind:'switch', idx};
  ovMyPick=pick; sfx('select');
  if (ovIsHost){
    ovB.picked[0]=true;
    if (ovOppPick) ovResolveTurn(); else ovUpdateMenu();
  } else {
    ovSend({t:'pick', pick});
    ovUpdateMenu();
  }
}

/* ── ターン解決（ホストのみ・既存の計算を流用） ── */
function ovValidatePick(side, pick){
  const B=ovB;
  if (!B || !pick) return '不正な操作です';
  const sd=B.sides[side], act=sd.team[sd.active];
  if (B.phase==='pick'){
    if (pick.kind==='move'){
      if (!alive(act)) return 'そのモンスターは たおれている';
      const mv=act.moves[pick.idx];
      if (!mv) return 'わざが ありません';
      if (mv.pp<=0) return 'PPが たりない';
      return null;
    }
    if (pick.kind==='switch'){
      const t=sd.team[pick.idx];
      if (!t) return 'モンスターが いない';
      if (pick.idx===sd.active) return 'すでに 出ている';
      if (!alive(t)) return 'たおれているモンスターは 出せない';
      return null;
    }
    return '不正な操作です';
  }
  if (B.phase==='switch'){
    if (!B.needSwitch[side]) return '今は こうたいできない';
    if (pick.kind!=='switch') return 'モンスターを えらんでください';
    const t=sd.team[pick.idx];
    if (!t || pick.idx===sd.active || !alive(t)) return 'そのモンスターは 出せない';
    return null;
  }
  return '今は 操作できません';
}
function ovEffSpd(B, s){
  const m=B.sides[s].team[B.sides[s].active];
  return m.spd * buffMul(m.spdBuf||0);
}
function ovDoSwitch(B, s, idx, events){
  B.sides[s].active=idx;
  const m=B.sides[s].team[idx];
  events.push({k:'switch', side:s, idx, line:ovSideLabel(s)+'は '+mname(m)+'を くりだした！'});
}
function ovExecMove(B, s, moveIdx, events){
  const me=B.sides[s].team[B.sides[s].active];
  const op=B.sides[1-s].team[B.sides[1-s].active];
  const mv=me.moves[moveIdx]; if (!mv) return;
  const md=MV[mv.id];
  mv.pp=Math.max(0, mv.pp-1);
  if (me.status==='sleep'){
    me.aTurns--;
    if (me.aTurns<=0){ me.status=null; events.push({k:'msg', side:s, line:mname(me)+'は めをさました！'}); }
    else events.push({k:'skip', side:s, line:mname(me)+'は ねむっている…'});
    return;
  }
  if (me.status==='paralysis' && Math.random()<.25){
    events.push({k:'skip', side:s, line:mname(me)+'は まひで うごけない！'});
    return;
  }
  let line=mname(me)+'の\n'+md.emoji+' '+md.name+'！';
  if (md.acc<100 && Math.random()*100>=md.acc){
    events.push({k:'atk', side:s, move:mv.id, target:1-s, miss:true, dmg:0, line:line+'\nしかし はずれた！'});
  } else if (md.power>0){
    const res=calcDmg(me, op, mv);
    op.hp=Math.max(0, op.hp-res.dmg);
    if (res.crit) line+='\nきゅうしょに あたった！';
    if (res.eff>1) line+='\nこうかはばつぐんだ！';
    else if (res.eff<1 && res.eff>0) line+='\nこうかはいまひとつ…';
    else if (res.eff===0) line+='\nこうかがない…';
    line+='\n'+mname(op)+'に '+res.dmg+'ダメージ！';
    events.push({k:'atk', side:s, move:mv.id, target:1-s, dmg:res.dmg, crit:res.crit, eff:res.eff, hpAfter:op.hp, line});
    if (!alive(op)) events.push({k:'faint', side:1-s, line:mname(op)+'は たおれた！'});
  } else {
    const effMsg=applyEff(md.eff, op, me);
    events.push({k:'atk', side:s, move:mv.id, target:1-s, dmg:0, eff:1, line:line+(effMsg||'\nしかし うまくきまらなかった…')});
  }
  /* やけどダメージ（ストーリーと同じく自分の行動後に発生） */
  if (alive(me) && me.status==='burn'){
    const bd=Math.max(1, Math.floor(me.maxHp/16));
    me.hp=Math.max(0, me.hp-bd);
    events.push({k:'burn', side:s, dmg:bd, hpAfter:me.hp, line:mname(me)+'は やけどで ダメージ！'});
    if (!alive(me)) events.push({k:'faint', side:s, line:mname(me)+'は たおれた！'});
  }
}
function ovResolveTurn(){
  const B=ovB, events=[];
  const picks=[ovMyPick, ovOppPick]; /* [ホスト, ゲスト] */
  [0,1].forEach(s=>{
    const pk=picks[s];
    if (pk && pk.kind==='switch'){ ovDoSwitch(B, s, pk.idx, events); picks[s]=null; }
  });
  const actors=[0,1].filter(s=>picks[s] && picks[s].kind==='move');
  actors.sort((a,b)=> (ovEffSpd(B,b)-ovEffSpd(B,a)) || (Math.random()<.5?-1:1));
  for (const s of actors){
    const me=B.sides[s].team[B.sides[s].active];
    const op=B.sides[1-s].team[B.sides[1-s].active];
    if (!alive(me) || !alive(op)) continue;
    ovExecMove(B, s, picks[s].idx, events);
  }
  ovMyPick=null; ovOppPick=null;
  ovAfterActions(events);
}
function ovAfterActions(events){
  const B=ovB;
  const need=[0,1].map(s=>{ const sd=B.sides[s]; return !alive(sd.team[sd.active]) && sd.team.some(alive); });
  const dead=[0,1].map(s=>{ const sd=B.sides[s]; return !alive(sd.team[sd.active]) && !sd.team.some(alive); });
  if (dead[0] || dead[1]){
    B.phase='over'; B.needSwitch=[false,false];
    B.winner = (dead[0] && dead[1]) ? -1 : (dead[0] ? 1 : 0);
    B.reason='全滅';
  } else if (need[0] || need[1]){
    B.phase='switch'; B.needSwitch=need; ovSwitchPicks={0:null, 1:null};
  } else {
    B.phase='pick'; B.needSwitch=[false,false]; B.picked=[false,false]; B.turn++;
  }
  const st=ovSnapshot();
  ovSend({t:'state', state:st, events});
  ovRenderBattle(st, events, false);
}
function ovOnSwitchPick(side, idx){
  if (!ovSwitchPicks) ovSwitchPicks={0:null, 1:null};
  ovSwitchPicks[side]=idx;
  const B=ovB;
  const done=[0,1].every(s=>!B.needSwitch[s] || ovSwitchPicks[s]!=null);
  if (!done){ ovUpdateMenu(); return; }
  const events=[];
  [0,1].forEach(s=>{ if (B.needSwitch[s]) ovDoSwitch(B, s, ovSwitchPicks[s], events); });
  ovSwitchPicks=null;
  B.phase='pick'; B.needSwitch=[false,false]; B.picked=[false,false]; B.turn++;
  const st=ovSnapshot();
  ovSend({t:'state', state:st, events});
  ovRenderBattle(st, events, false);
}

/* ── 結果 / 再戦 ── */
function ovShowResult(){
  if (!ovB) return;
  const r=ovEl('ov-result');
  const win = ovB.winner===ovMySide, draw = ovB.winner===-1;
  if (window.__pwSession?.spectator){
    ovEl('ov-result-emoji').textContent='🏁';
    ovEl('ov-result-title').textContent=draw?'引き分け':(ovB.winner===0?'ホスト':'ゲスト')+'の勝利！';
    ovEl('ov-result-msg').textContent=ovB.turn+'ターンで決着しました。';
    r.querySelector('button').style.display='none';
    r.classList.remove('hidden'); r.classList.add('flex');
    return;
  }
  /* フレンド戦績（friends.js）へ記録: ホスト/ゲスト共通の結果表示地点。
     オンライン対戦の通常決着（全滅）のみ記録し、切断による終了は記録しない */
  if (!ovMatchRecorded && !(ovB.reason && ovB.reason.indexOf('接続')>=0)){
    ovMatchRecorded=true;
    if (window.PWFriends && PWFriends.recordMatch) PWFriends.recordMatch(draw?'draw':win?'win':'lose');
  }
  ovEl('ov-result-emoji').textContent = draw ? '🤝' : win ? '🏆' : '😢';
  ovEl('ov-result-title').textContent = draw ? '引き分け' : win ? '勝利！' : '敗北…';
  const pwCoins = (win && window.__pwRpgGrantOnline) ? window.__pwRpgGrantOnline() : 0;
  ovEl('ov-result-msg').textContent = (ovB.reason ? ovB.reason+'。' : '') + ovB.turn + 'ターンで決着しました。' + (pwCoins > 0 ? ' 🪙共通コイン +' + pwCoins : '');
  r.querySelector('button').style.display = (ovB.reason && ovB.reason.indexOf('接続')>=0) ? 'none' : '';
  r.classList.remove('hidden'); r.classList.add('flex');
  if (win) spawnConfetti();
}
function ovShowResultCustom(title, msg){
  const r=ovEl('ov-result');
  ovEl('ov-result-emoji').textContent='📡';
  ovEl('ov-result-title').textContent=title;
  ovEl('ov-result-msg').textContent=msg;
  r.querySelector('button').style.display='none';
  r.classList.remove('hidden'); r.classList.add('flex');
}
function ovRematch(){
  if (window.__pwSession){
    __pwSession.rematch();
    ovEl('ov-result-msg').textContent='再戦を申し込みました。相手の返事を待っています。';
    return;
  }
  const r=ovEl('ov-result');
  r.classList.add('hidden'); r.classList.remove('flex');
  if (ovIsHost) ovBackToSelect();
  else { ovSend({t:'rematch'}); showToast('再戦を申し込みました'); }
}
function ovBackToSelect(){
  ovB=null; ovView=null; ovMyPick=null; ovOppPick=null; ovLocalSwitchPick=null;
  ovHostTeam=null; ovGuestTeam=null; ovOppTeamReady=false; ovConfirmed=false; ovSel=[];
  const r=ovEl('ov-result');
  r.classList.add('hidden'); r.classList.remove('flex');
  ovShowSelect();
  ovSend({t:'select'});
}

/* ── 切断対策 ── */
function ovOnDisconnected(){
  if (ovClosing) return;
  ovConn=null;
  ovStopHeartbeat();
  if (ovPhase==='battle' && ovB && ovB.phase!=='over'){
    ovReconnecting=true;
    ovUpdateMenu();
    if (curScreen==='sc-battle') setMsg('接続が切れました。\n再接続を試みています…');
    showToast('接続が切れました。再接続を試みています…');
    if (ovIsHost){
      /* ホストは部屋を維持して60秒待つ。超過したら対戦終了 */
      clearTimeout(ovDcTimer);
      ovDcTimer=setTimeout(ovForfeit, 60000);
    } else {
      ovScheduleReconnect();
    }
    return;
  }
  if (ovPhase==='select'){
    if (ovIsHost){
      ovPhase='lobby';
      ovGuestTeam=null; ovOppTeamReady=false; ovConfirmed=false; ovHostTeam=null; ovSel=[];
      ovEl('ov-select').classList.add('hidden');
      ovEl('ov-lobby').classList.remove('hidden');
      ovSetStatus('相手が退出しました。参加を待っています…');
    } else {
      ovReconnecting=true;
      ovScheduleReconnect();
    }
    return;
  }
  if (ovPhase==='lobby') ovSetStatus('<span class="ov-err">接続が切れました。もう一度お試しください。</span>');
}
function ovForfeit(){
  if (!ovReconnecting) return;
  ovReconnecting=false;
  ovTeardown();
  if (ovB && ovB.phase!=='over'){
    ovB.phase='over';
    ovB.winner=ovMySide;
    ovB.reason='相手との接続が切れました';
    ovUpdateMenu();
    ovShowResult();
  }
}
function ovScheduleReconnect(){
  clearTimeout(ovRetryTimer);
  let tries=0;
  const attempt=()=>{
    if (ovClosing || !ovReconnecting) return;
    tries++;
    if (tries>20){
      ovReconnecting=false;
      if (ovPhase==='battle') ovShowResultCustom('対戦終了', 'ホストとの接続が切れました。再接続できませんでした。');
      else {
        ovPhase='lobby';
        ovEl('ov-select').classList.add('hidden');
        ovEl('ov-lobby').classList.remove('hidden');
        ovSetStatus('<span class="ov-err">ホストとの接続が切れました。再接続できませんでした。</span>');
      }
      return;
    }
    ovRetryTimer=setTimeout(attempt, 5000);
    try{
      if (ovPeer){ try{ ovPeer.destroy(); }catch(e){} }
      ovPeer=new Peer(undefined, OV_PEER_OPTS);
      ovPeer.on('open', ()=>{
        const c=ovPeer.connect(OV_PREFIX+ovRoomCode, {reliable:true});
        ovSetupConn(c);
        c.on('open', ()=>{ ovSend({t:'hello'}); });
      });
      ovPeer.on('error', ()=>{});
    }catch(e){}
  };
  ovRetryTimer=setTimeout(attempt, 1500);
}

// INIT
window.onload=function(){
  icons();
  refreshContBtn();
  /* クラウド保存の復元（account.js のマージ）は onload より遅れて届くことがあり、
     その場合は hasSave() が後から true になる。タイトル表示中は定期的に再判定して
     「つづきから」を後からでも表示する（セーブがあるのに導線が出ない事故防止） */
  [600,1500,3000,6000].forEach(ms=>setTimeout(refreshContBtn,ms));
  setInterval(()=>{if(curScreen==='sc-title')refreshContBtn()},1500);
  refreshSetUI();
  if (window.PWSolo){ const ob=document.querySelector('button[onclick="openOnline()"]'); if(ob) ob.style.display='none'; } /* ソロモードではオンライン入口を隠す */
  const tm=document.getElementById('title-mons');
  if(tm){tm.innerHTML='';['A','B','C'].forEach((sp,i)=>{const d=M[sp];const div=document.createElement('div');div.className='title-mon '+d.anim;div.style.background=d.bg;div.style.animationDelay=(i*0.35)+'s';div.innerHTML=`<svg width="62" height="62" viewBox="0 0 200 200">${d.draw()}</svg>`;tm.appendChild(div)})}
};
