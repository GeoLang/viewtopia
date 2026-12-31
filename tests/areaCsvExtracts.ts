// World Bank, life expectancy at birth, SP.DYN.LE00.IN
export const WORLD_BANK = `"Data Source","World Development Indicators",\r

"Last Updated Date","2026-12-16",\r

"Country Name","Country Code","Indicator Name","Indicator Code","1960","2023","2024","2025",\r
"Germany","DEU","Life expectancy at birth, total (years)","SP.DYN.LE00.IN","69.0640731707317","81.0414634146342","80.7926829268293","",\r
"France","FRA","Life expectancy at birth, total (years)","SP.DYN.LE00.IN","69.8682926829268","82.8317073170732","82.9804878048781","",\r
"Greece","GRC","Life expectancy at birth, total (years)","SP.DYN.LE00.IN","70.4343170731707","81.7365853658537","81.8390243902439","",\r
"Not classified","INX","Life expectancy at birth, total (years)","SP.DYN.LE00.IN","","","","",\r
"World","WLD","Life expectancy at birth, total (years)","SP.DYN.LE00.IN","50.9418860745353","73.3314470316846","73.4830732048507","",\r
`;

// INSEE, Filosofi 2020, FILO2020_DISP_DEP.csv
export const INSEE = `CODGEO;NBMEN20;NBPERS20;NBUC20;Q120;RD;GI20\r
01;269049;635968;429299,8;18090;3,4;0,298\r
02;225198;513595;352012,8;15050;3,0;0,255\r
03;159465;324754;233237,8;15820;2,9;0,248\r
`;

// Destatis, gpg-eu-mitgliedstaaten.csv
export const DESTATIS = `Staat;Verdienstunterschied in %\r
Estland;18,8\r
Deutschland;15,6\r
Belgien;0,7\r
Luxemburg;-0,8\r
`;

// US Census Bureau, co-est2024-alldata.csv
export const CENSUS = `SUMLEV,REGION,DIVISION,STATE,COUNTY,STNAME,CTYNAME,ESTIMATESBASE2020,POPESTIMATE2020
040,3,6,01,000,Alabama,Alabama,5025369,5033094
050,3,6,01,001,Alabama,Autauga County,58800,58909
050,3,6,01,003,Alabama,Baldwin County,231767,233244
050,4,9,02,068,Alaska,Denali Borough,1624,1614
050,2,4,46,102,South Dakota,Oglala Lakota County,13671,13648
`;

// canton of Zug, COVID19_Fallzahlen_Kanton_ZG_total.csv, first columns
export const ZUG = `date,time,abbreviation_canton_and_fl,ncumul_tested,ncumul_conf,new_hosp,current_hosp,current_icu
2020-04-07,08:00,ZG,,157,,15,8
2020-04-08,08:00,ZG,,162,,12,9
2020-04-10,08:00,ZG,,168,,15,9
2020-07-21,08:00,ZG,,265,,2,1
2020-07-22,08:00,ZG,,268,,1,0
`;

// Bundesnetzagentur, Ladesaeulenregister, some columns, the coordinate columns renamed and those of two rows changed
export const CHARGING_POINTS = `Lades\u00e4ulenregister Bundesnetzagentur;;;;;;\r
;;;;;;\r
Letzte Aktualisierung vom: 08.12.2026;;;;;;\r
Allgemeine Informationen;;;;;;1. Ladepunkt\r
Ladeeinrichtungs-ID;Betreiber;Inbetriebnahmedatum;Postleitzahl;latitude;longitude;Bezahlsysteme\r
1063962;smopi;23.11.2022;72535;48,449424;9,672201;"Onlinezahlungsverfahren;RFID-Karte"\r
1063963;smopi;23.11.2022;72535;48,449;9,672;"Onlinezahlungsverfahren;RFID-Karte"\r
1063964;smopi;23.11.2022;72535;;;"Onlinezahlungsverfahren;RFID-Karte"\r
`;
