import { lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import usStateFlagMappings from "../../../data/substances/usStateFlagMappings.json";
import worldMap from "../../data/geo/worldMap.generated.json";
import { getCountryCode, getNationalCountryCode } from "./countryCodes";

function pairs(table: string): Array<[string, string]> {
  return table.trim().split("\n").map((line) => {
    const bar = line.indexOf("|");
    return [line.slice(0, bar), line.slice(bar + 1)];
  });
}

const EXISTING_LOOKUPS = pairs(`
United States|us
United Kingdom|gb
Germany|de
France|fr
Australia|au
Canada|ca
Netherlands|nl
Switzerland|ch
Austria|at
Belgium|be
Spain|es
Italy|it
Japan|jp
New Zealand|nz
Sweden|se
Norway|no
Denmark|dk
Finland|fi
Poland|pl
Portugal|pt
Brazil|br
Bolivia|bo
Mexico|mx
Russia|ru
Chile|cl
China|cn
Colombia|co
Costa Rica|cr
India|in
South Africa|za
Argentina|ar
Bahamas|bs
Bangladesh|bd
Belarus|by
British Virgin Islands|vg
Bulgaria|bg
Croatia|hr
Cambodia|kh
Cyprus|cy
Czech Republic|cz
Djibouti|dj
Egypt|eg
Estonia|ee
Ethiopia|et
European Union|european_union
Greece|gr
Hong Kong|hk
Hungary|hu
Iceland|is
Indonesia|id
Iran|ir
Ireland|ie
Israel|il
Kenya|ke
Kuwait|kw
Latvia|lv
Laos|la
Lithuania|lt
Luxembourg|lu
Malaysia|my
Malta|mt
Morocco|ma
Moldova|md
Nigeria|ng
North Korea|kp
Peru|pe
Pakistan|pk
Philippines|ph
Romania|ro
Saudi Arabia|sa
Russian Federation|ru
Rwanda|rw
Serbia|rs
Singapore|sg
Slovakia|sk
Slovak Republic|sk
Slovenia|si
Somalia|so
Sri Lanka|lk
South Korea|kr
Taiwan|tw
Thailand|th
Turkey|tr
Uganda|ug
Ukraine|ua
United Arab Emirates|ae
Vietnam|vn
Yemen|ye
Zambia|zm
Gabon|ga
Guernsey|gg
Isle of Man|im
Jamaica|jm
Jersey|je
Kazakhstan|kz
Uruguay|uy
Vanuatu|vu
`);

const CANONICAL_NAMES = pairs(`
ad|Andorra
ae|United Arab Emirates
af|Afghanistan
ag|Antigua and Barbuda
ai|Anguilla
al|Albania
am|Armenia
ao|Angola
ar|Argentina
as|American Samoa
at|Austria
au|Australia
aw|Aruba
ax|Åland Islands
az|Azerbaijan
ba|Bosnia and Herzegovina
bb|Barbados
bd|Bangladesh
be|Belgium
bf|Burkina Faso
bg|Bulgaria
bh|Bahrain
bi|Burundi
bj|Benin
bl|Saint Barthélemy
bm|Bermuda
bn|Brunei
bo|Bolivia
br|Brazil
bs|Bahamas
bt|Bhutan
bw|Botswana
by|Belarus
bz|Belize
ca|Canada
cd|Democratic Republic of the Congo
cf|Central African Republic
cg|Republic of the Congo
ch|Switzerland
ci|Côte d'Ivoire
ck|Cook Islands
cl|Chile
cm|Cameroon
cn|China
co|Colombia
cr|Costa Rica
cu|Cuba
cv|Cabo Verde
cw|Curaçao
cy|Cyprus
cz|Czech Republic
de|Germany
dj|Djibouti
dk|Denmark
dm|Dominica
do|Dominican Republic
dz|Algeria
ec|Ecuador
ee|Estonia
eg|Egypt
eh|Western Sahara
er|Eritrea
es|Spain
et|Ethiopia
fi|Finland
fj|Fiji
fk|Falkland Islands
fm|Federated States of Micronesia
fo|Faroe Islands
fr|France
ga|Gabon
gb|United Kingdom
gd|Grenada
ge|Georgia
gg|Guernsey
gh|Ghana
gl|Greenland
gm|Gambia
gn|Guinea
gq|Equatorial Guinea
gr|Greece
gs|South Georgia and the South Sandwich Islands
gt|Guatemala
gu|Guam
gw|Guinea-Bissau
gy|Guyana
hk|Hong Kong
hm|Heard Island and McDonald Islands
hn|Honduras
hr|Croatia
ht|Haiti
hu|Hungary
id|Indonesia
ie|Ireland
il|Israel
im|Isle of Man
in|India
io|British Indian Ocean Territory
iq|Iraq
ir|Iran
is|Iceland
it|Italy
je|Jersey
jm|Jamaica
jo|Jordan
jp|Japan
ke|Kenya
kg|Kyrgyzstan
kh|Cambodia
ki|Kiribati
km|Comoros
kn|Saint Kitts and Nevis
kp|North Korea
kr|South Korea
kw|Kuwait
ky|Cayman Islands
kz|Kazakhstan
la|Laos
lb|Lebanon
lc|Saint Lucia
li|Liechtenstein
lk|Sri Lanka
lr|Liberia
ls|Lesotho
lt|Lithuania
lu|Luxembourg
lv|Latvia
ly|Libya
ma|Morocco
mc|Monaco
md|Moldova
me|Montenegro
mf|Saint Martin (French part)
mg|Madagascar
mh|Marshall Islands
mk|North Macedonia
ml|Mali
mm|Myanmar
mn|Mongolia
mo|Macao
mp|Northern Mariana Islands
mr|Mauritania
ms|Montserrat
mt|Malta
mu|Mauritius
mv|Maldives
mw|Malawi
mx|Mexico
my|Malaysia
mz|Mozambique
na|Namibia
nc|New Caledonia
ne|Niger
nf|Norfolk Island
ng|Nigeria
ni|Nicaragua
nl|Netherlands
no|Norway
np|Nepal
nr|Nauru
nu|Niue
nz|New Zealand
om|Oman
pa|Panama
pe|Peru
pf|French Polynesia
pg|Papua New Guinea
ph|Philippines
pk|Pakistan
pl|Poland
pm|Saint Pierre and Miquelon
pn|Pitcairn Islands
pr|Puerto Rico
ps|Palestine
pt|Portugal
pw|Palau
py|Paraguay
qa|Qatar
ro|Romania
rs|Serbia
ru|Russia
rw|Rwanda
sa|Saudi Arabia
sb|Solomon Islands
sc|Seychelles
sd|Sudan
se|Sweden
sg|Singapore
sh|Saint Helena, Ascension and Tristan da Cunha
si|Slovenia
sk|Slovakia
sl|Sierra Leone
sm|San Marino
sn|Senegal
so|Somalia
sr|Suriname
ss|South Sudan
st|São Tomé and Príncipe
sv|El Salvador
sx|Sint Maarten
sy|Syria
sz|Eswatini
tc|Turks and Caicos Islands
td|Chad
tf|French Southern Territories
tg|Togo
th|Thailand
tj|Tajikistan
tl|Timor-Leste
tm|Turkmenistan
tn|Tunisia
to|Tonga
tr|Turkey
tt|Trinidad and Tobago
tv|Tuvalu
tw|Taiwan
tz|Tanzania
ua|Ukraine
ug|Uganda
us|United States
uy|Uruguay
uz|Uzbekistan
va|Vatican City
vc|Saint Vincent and the Grenadines
ve|Venezuela
vg|British Virgin Islands
vi|United States Virgin Islands
vn|Vietnam
vu|Vanuatu
wf|Wallis and Futuna
ws|Samoa
ye|Yemen
za|South Africa
zm|Zambia
zw|Zimbabwe
`);

const ALIASES = pairs(`
Tunisia|tn
Democratic Republic of the Congo|cd
DR Congo|cd
DRC|cd
Congo-Kinshasa|cd
Republic of the Congo|cg
Congo-Brazzaville|cg
Congo (Brazzaville)|cg
Côte d'Ivoire|ci
Cote d'Ivoire|ci
Ivory Coast|ci
Myanmar|mm
Burma|mm
Eswatini|sz
Swaziland|sz
North Macedonia|mk
Macedonia|mk
Republic of North Macedonia|mk
Timor-Leste|tl
East Timor|tl
Cabo Verde|cv
Cape Verde|cv
Türkiye|tr
Turkey|tr
Czechia|cz
Czech Republic|cz
South Korea|kr
Republic of Korea|kr
North Korea|kp
Democratic People's Republic of Korea|kp
DPRK|kp
Palestine|ps
State of Palestine|ps
Taiwan|tw
Vatican City|va
Holy See|va
Sint Maarten|sx
Sint Maarten (Dutch part)|sx
Saint Martin (French part)|mf
Niger|ne
Nigeria|ng
Dominica|dm
Dominican Republic|do
Sudan|sd
South Sudan|ss
Samoa|ws
American Samoa|as
Guinea|gn
Equatorial Guinea|gq
Guinea-Bissau|gw
Papua New Guinea|pg
United States of America|us
USA|us
UK|gb
UAE|ae
Viet Nam|vn
`);

const TERRITORIES = pairs(`
Antarctica|aq
Caribbean Netherlands|bq
Bonaire, Sint Eustatius and Saba|bq
Bonaire|bq-bo
Saba|bq-sa
Sint Eustatius|bq-se
Bouvet Island|bv
Cocos (Keeling) Islands|cc
Christmas Island|cx
French Guiana|gf
Gibraltar|gi
Guadeloupe|gp
Martinique|mq
Réunion|re
Reunion|re
Svalbard and Jan Mayen|sj
Svalbard|sj
Tokelau|tk
United States Minor Outlying Islands|um
U.S. Minor Outlying Islands|um
Kosovo|xk
Republic of Kosovo|xk
Mayotte|yt
Republic of Molossia|molossia
Molossia|molossia
`);

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function mappedCountryCodes(): string[] {
  const source = readFileSync(path.join(REPO_ROOT, "src/utils/data/countryCodes.ts"), "utf8");
  return [...new Set([...source.matchAll(/\]:\s*"([^"]+)"/g)].map((match) => match[1]))].sort();
}

function expectSvgFlag(code: string) {
  const rel = `public/flags/${code}.svg`;
  const file = path.join(REPO_ROOT, rel);
  const stat = lstatSync(file);
  expect(stat.isSymbolicLink(), `${rel} must be a regular file`).toBe(false);
  expect(stat.isFile(), rel).toBe(true);
  const body = readFileSync(file, "utf8");
  expect(body.trimStart().startsWith("<svg"), rel).toBe(true);
}

describe("country codes", () => {
  it("keeps the original name lookups", () => {
    expect(EXISTING_LOOKUPS).toHaveLength(97);
    for (const [name, code] of EXISTING_LOOKUPS) {
      expect(getCountryCode(name), name).toBe(code);
      expect(getNationalCountryCode(name), name).toBe(code);
    }
  });

  it("resolves every world map code from its canonical English name", () => {
    const mapCodes = Object.keys(worldMap.countries).sort();
    expect(mapCodes).toHaveLength(235);
    expect(CANONICAL_NAMES.map(([code]) => code).sort()).toEqual(mapCodes);
    for (const [code, name] of CANONICAL_NAMES) {
      expect(getCountryCode(name), name).toBe(code);
      expect(getNationalCountryCode(name), name).toBe(code);
    }
  });

  it("resolves common unambiguous aliases", () => {
    for (const [name, code] of ALIASES) {
      expect(getCountryCode(name), name).toBe(code);
      expect(getNationalCountryCode(name), name).toBe(code);
    }
    expect(getCountryCode("Tuvalu")).toBe("tv");
    expect(getNationalCountryCode("Tuvalu")).toBe("tv");
  });

  it("keeps the United States and Tasmania fallbacks", () => {
    expect(getCountryCode("United States - California")).toBe("us");
    expect(getCountryCode("United States - Georgia")).toBe("us");
    expect(getCountryCode("Tasmania")).toBe("au");
    expect(getCountryCode("Hobart, Tasmania")).toBe("au");
    expect(getNationalCountryCode("United States - California")).toBeNull();
    expect(getNationalCountryCode("Tasmania")).toBeNull();
    expect(getCountryCode("Georgia")).toBe("ge");
    expect(getNationalCountryCode("Georgia")).toBe("ge");
  });

  it("leaves ambiguous and unknown names unresolved", () => {
    for (const name of ["Congo", "Korea", "Virgin Islands", "tunisia", "Not a country", ""]) {
      expect(getCountryCode(name), name).toBeNull();
      expect(getNationalCountryCode(name), name).toBeNull();
    }
    expect(getCountryCode("European Union")).toBe("european_union");
  });

  it("resolves the remaining ISO territories, Kosovo, and Molossia", () => {
    for (const [name, code] of TERRITORIES) {
      expect(getCountryCode(name), name).toBe(code);
      expect(getNationalCountryCode(name), name).toBe(code);
    }
  });

  it("ships a circle flag for every mapped and world map country code", () => {
    const mapped = mappedCountryCodes();
    expect(mapped.length).toBeGreaterThan(250);
    for (const code of new Set([...mapped, ...Object.keys(worldMap.countries)])) {
      expectSvgFlag(code);
    }
  });

  it("ships a flag file for every US state and territory mapping", () => {
    for (const [name, file] of Object.entries(usStateFlagMappings)) {
      const stat = lstatSync(path.join(REPO_ROOT, `public/flags/us/${file}`));
      expect(stat.isSymbolicLink(), `${name} must be a regular file`).toBe(false);
      expect(stat.isFile() && stat.size > 0, name).toBe(true);
    }
  });
});
