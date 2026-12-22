// Conservative country hints for local phone numbers on a card.
//
// Evidence only, strongest first:
//   1. printed address: country name, strong postcode format, or major city
//   2. one explicit international phone (+CC or 00CC) on the same card
//   3. ccTLD of a printed website or email domain
// Digit format alone is never enough. Local numbers are converted only when
// the chosen country's numbering plan says the number is valid; explicit
// international numbers are never rewritten.
import { parsePhoneNumberFromString } from 'libphonenumber-js/min'

// Common card countries. Names are matched with letter boundaries and are
// checked before postcodes and cities. Order in the list does not matter.
const NAMES = [
  ['Singapore', 'SG'], ['Singapura', 'SG'], ['新加坡', 'SG'],
  ['Japan', 'JP'], ['日本', 'JP'],
  ['South Korea', 'KR'], ['Republic of Korea', 'KR'], ['Korea', 'KR'], ['대한민국', 'KR'], ['한국', 'KR'],
  ['China', 'CN'], ['People\'s Republic of China', 'CN'], ['中华人民共和国', 'CN'], ['中国', 'CN'], ['中國', 'CN'],
  ['Hong Kong', 'HK'], ['香港', 'HK'], ['Macau', 'MO'], ['Macao', 'MO'], ['澳門', 'MO'], ['澳门', 'MO'],
  ['Taiwan', 'TW'], ['台灣', 'TW'], ['台湾', 'TW'], ['臺灣', 'TW'],
  ['Malaysia', 'MY'], ['马来西亚', 'MY'], ['馬來西亞', 'MY'],
  ['Indonesia', 'ID'], ['印度尼西亚', 'ID'], ['印尼', 'ID'],
  ['Thailand', 'TH'], ['泰国', 'TH'], ['泰國', 'TH'],
  ['Vietnam', 'VN'], ['Viet Nam', 'VN'], ['越南', 'VN'],
  ['Philippines', 'PH'], ['菲律宾', 'PH'], ['菲律賓', 'PH'],
  ['India', 'IN'], ['印度', 'IN'],
  ['Australia', 'AU'], ['澳大利亚', 'AU'], ['澳洲', 'AU'],
  ['New Zealand', 'NZ'], ['新西兰', 'NZ'], ['紐西蘭', 'NZ'],
  ['United Kingdom', 'GB'], ['Great Britain', 'GB'], ['England', 'GB'], ['Scotland', 'GB'], ['Wales', 'GB'], ['UK', 'GB'], ['英国', 'GB'], ['英國', 'GB'],
  ['United States of America', 'US'], ['United States', 'US'], ['USA', 'US'], ['U.S.A.', 'US'], ['美国', 'US'], ['美國', 'US'],
  ['Canada', 'CA'], ['加拿大', 'CA'],
  ['Germany', 'DE'], ['Deutschland', 'DE'], ['德国', 'DE'], ['德國', 'DE'],
  ['France', 'FR'], ['法国', 'FR'], ['法國', 'FR'],
  ['Netherlands', 'NL'], ['The Netherlands', 'NL'], ['Nederland', 'NL'], ['荷兰', 'NL'], ['荷蘭', 'NL'],
  ['Belgium', 'BE'], ['België', 'BE'], ['Belgique', 'BE'], ['比利时', 'BE'],
  ['Switzerland', 'CH'], ['Schweiz', 'CH'], ['Suisse', 'CH'], ['瑞士', 'CH'],
  ['Austria', 'AT'], ['Österreich', 'AT'], ['奥地利', 'AT'],
  ['Italy', 'IT'], ['Italia', 'IT'], ['意大利', 'IT'],
  ['Spain', 'ES'], ['España', 'ES'], ['西班牙', 'ES'],
  ['Portugal', 'PT'], ['葡萄牙', 'PT'],
  ['Sweden', 'SE'], ['Sverige', 'SE'], ['瑞典', 'SE'],
  ['Norway', 'NO'], ['Norge', 'NO'], ['挪威', 'NO'],
  ['Denmark', 'DK'], ['Danmark', 'DK'], ['丹麦', 'DK'],
  ['Finland', 'FI'], ['Suomi', 'FI'], ['芬兰', 'FI'],
  ['Ireland', 'IE'], ['爱尔兰', 'IE'],
  ['Poland', 'PL'], ['Polska', 'PL'], ['波兰', 'PL'],
  ['Czech Republic', 'CZ'], ['Czechia', 'CZ'], ['捷克', 'CZ'],
  ['Greece', 'GR'], ['希腊', 'GR'],
  ['Russia', 'RU'], ['Россия', 'RU'], ['俄罗斯', 'RU'],
  ['Turkey', 'TR'], ['Türkiye', 'TR'], ['土耳其', 'TR'],
  ['United Arab Emirates', 'AE'], ['UAE', 'AE'], ['阿联酋', 'AE'],
  ['Saudi Arabia', 'SA'], ['沙特', 'SA'],
  ['Qatar', 'QA'], ['卡塔尔', 'QA'],
  ['Israel', 'IL'], ['以色列', 'IL'],
  ['Brazil', 'BR'], ['Brasil', 'BR'], ['巴西', 'BR'],
  ['Mexico', 'MX'], ['México', 'MX'], ['墨西哥', 'MX'],
  ['Argentina', 'AR'], ['阿根廷', 'AR'],
  ['Chile', 'CL'], ['智利', 'CL'],
  ['Colombia', 'CO'], ['哥伦比亚', 'CO'],
  ['Peru', 'PE'], ['Perú', 'PE'], ['秘鲁', 'PE'],
  ['South Africa', 'ZA'], ['南非', 'ZA'],
  ['Nigeria', 'NG'], ['尼日利亚', 'NG'],
  ['Kenya', 'KE'], ['肯尼亚', 'KE'],
  ['Egypt', 'EG'], ['埃及', 'EG'],
  ['Pakistan', 'PK'], ['巴基斯坦', 'PK'],
  ['Bangladesh', 'BD'], ['孟加拉', 'BD'],
  ['Sri Lanka', 'LK'], ['斯里兰卡', 'LK'],
  ['Nepal', 'NP'], ['尼泊尔', 'NP'],
  ['Myanmar', 'MM'], ['缅甸', 'MM'],
  ['Cambodia', 'KH'], ['柬埔寨', 'KH'],
  ['Laos', 'LA'], ['老挝', 'LA'],
  ['Brunei', 'BN'], ['文莱', 'BN'],
  ['Hungary', 'HU'], ['匈牙利', 'HU'],
  ['Romania', 'RO'], ['罗马尼亚', 'RO'],
  ['Ukraine', 'UA'], ['乌克兰', 'UA'],
  ['Luxembourg', 'LU'], ['卢森堡', 'LU'],
  ['Iceland', 'IS'], ['冰岛', 'IS'],
  ['Estonia', 'EE'], ['爱沙尼亚', 'EE'],
  ['Latvia', 'LV'], ['拉脱维亚', 'LV'],
  ['Lithuania', 'LT'], ['立陶宛', 'LT'],
  ['Malta', 'MT'], ['马耳他', 'MT'],
  ['Cyprus', 'CY'], ['塞浦路斯', 'CY'],
  ['Croatia', 'HR'], ['克罗地亚', 'HR'],
  ['Slovakia', 'SK'], ['斯洛伐克', 'SK'],
  ['Slovenia', 'SI'], ['斯洛文尼亚', 'SI'],
  ['Bulgaria', 'BG'], ['保加利亚', 'BG'],
  ['Morocco', 'MA'], ['摩洛哥', 'MA'],
  ['Tunisia', 'TN'], ['突尼斯', 'TN'],
  ['Ghana', 'GH'], ['加纳', 'GH'],
  ['Ethiopia', 'ET'], ['埃塞俄比亚', 'ET'],
  ['Tanzania', 'TZ'], ['坦桑尼亚', 'TZ'],
  ['Uganda', 'UG'], ['乌干达', 'UG'],
  ['Zimbabwe', 'ZW'], ['津巴布韦', 'ZW'],
  ['Mauritius', 'MU'], ['毛里求斯', 'MU'],
  ['Oman', 'OM'], ['阿曼', 'OM'],
  ['Kuwait', 'KW'], ['科威特', 'KW'],
  ['Bahrain', 'BH'], ['巴林', 'BH'],
  ['Jordan', 'JO'], ['约旦', 'JO'],
  ['Lebanon', 'LB'], ['黎巴嫩', 'LB'],
  ['Kazakhstan', 'KZ'], ['哈萨克斯坦', 'KZ'],
  ['Uzbekistan', 'UZ'], ['乌兹别克斯坦', 'UZ'],
  ['Mongolia', 'MN'], ['蒙古', 'MN'],
]
// Major cities and regions used only for address evidence (never a TLD or a
// digit format alone). A conflict between two countries gives no hint.
const CITIES = [
  ['SG', ['Singapore']],
  ['JP', ['Tokyo', 'Osaka', 'Kyoto', 'Yokohama', 'Nagoya', 'Sapporo', 'Fukuoka', 'Kobe', 'Sendai', 'Hiroshima', 'Naha', '東京', '大阪', '京都', '横浜', '名古屋', '札幌', '福岡', '神戸', '仙台', '広島', '那覇']],
  ['KR', ['Seoul', 'Busan', 'Incheon', 'Daegu', 'Daejeon', 'Gwangju', 'Suwon', 'Ulsan', 'Sejong', '서울', '부산', '인천', '대구', '대전', '광주', '수원', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주']],
  ['CN', ['Beijing', 'Shanghai', 'Guangzhou', 'Shenzhen', 'Hangzhou', 'Chengdu', 'Nanjing', 'Wuhan', 'Suzhou', 'Tianjin', 'Chongqing', 'Xi\'an', 'Xiamen', 'Qingdao', 'Dalian', 'Ningbo', 'Changsha', 'Zhengzhou', 'Jinan', 'Hefei', 'Fuzhou', 'Kunming', 'Shenyang', 'Harbin', '北京', '上海', '广州', '廣州', '深圳', '杭州', '成都', '南京', '武汉', '武漢', '苏州', '蘇州', '天津', '重庆', '重慶', '西安', '厦门', '廈門', '青岛', '青島', '大连', '大連', '宁波', '寧波', '长沙', '長沙', '郑州', '鄭州', '济南', '濟南', '合肥', '福州', '昆明', '沈阳', '瀋陽', '哈尔滨', '哈爾濱']],
  ['HK', ['Hong Kong', 'Kowloon', 'Central', 'Causeway Bay', 'Tsim Sha Tsui', '香港', '九龍', '中環', '銅鑼灣', '尖沙咀']],
  ['TW', ['Taipei', 'New Taipei', 'Taichung', 'Kaohsiung', 'Tainan', 'Taoyuan', 'Hsinchu', 'Keelung', '台北', '臺北', '新北', '台中', '臺中', '高雄', '台南', '臺南', '桃園', '新竹', '基隆']],
  ['MO', ['Macau', 'Macao', 'Taipa', '澳門', '澳门', '氹仔']],
  ['MY', ['Kuala Lumpur', 'Selangor', 'Penang', 'Johor', 'Johor Bahru', 'Petaling Jaya', 'Subang Jaya', 'Shah Alam', 'Kota Kinabalu', 'Kuching', 'Ipoh', 'Malacca', 'Melaka', 'Putrajaya', 'Cyberjaya', '槟城', '檳城', '新山', '吉隆坡']],
  ['ID', ['Jakarta', 'Surabaya', 'Bandung', 'Bali', 'Denpasar', 'Medan', 'Semarang', 'Yogyakarta', 'Makassar', 'Tangerang', 'Bekasi', 'Depok', 'Bogor', 'Batam']],
  ['TH', ['Bangkok', 'Chiang Mai', 'Phuket', 'Nonthaburi', 'Samut Prakan', 'Pattaya', 'Hat Yai', 'Khon Kaen', 'กรุงเทพ', 'เชียงใหม่', 'ภูเก็ต']],
  ['VN', ['Ho Chi Minh', 'Hanoi', 'Ha Noi', 'Da Nang', 'Hai Phong', 'Can Tho', 'Binh Duong', 'Dong Nai', 'Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng']],
  ['PH', ['Manila', 'Makati', 'Quezon City', 'Cebu', 'Taguig', 'Pasig', 'Davao', 'Mandaluyong', 'Pasay', 'Parañaque', 'Alabang']],
  ['IN', ['Mumbai', 'Bengaluru', 'Bangalore', 'New Delhi', 'Delhi', 'Chennai', 'Hyderabad', 'Pune', 'Kolkata', 'Ahmedabad', 'Gurugram', 'Gurgaon', 'Noida', 'Jaipur', 'Kochi', 'Coimbatore', 'Chandigarh', 'Lucknow', 'Indore']],
  ['AU', ['Sydney', 'Melbourne', 'Brisbane', 'Perth', 'Adelaide', 'Canberra', 'Hobart', 'Darwin', 'Gold Coast', 'Newcastle', 'Wollongong', 'Geelong', 'New South Wales', 'Queensland', 'Western Australia', 'South Australia', 'Tasmania']],
  ['NZ', ['Auckland', 'Wellington', 'Christchurch', 'Hamilton', 'Tauranga', 'Dunedin', 'Queenstown']],
  ['GB', ['London', 'Manchester', 'Birmingham', 'Edinburgh', 'Glasgow', 'Leeds', 'Bristol', 'Cambridge', 'Oxford', 'Liverpool', 'Sheffield', 'Newcastle upon Tyne', 'Nottingham', 'Southampton', 'Cardiff', 'Belfast', 'Reading', 'Slough']],
  ['US', ['New York', 'San Francisco', 'Los Angeles', 'Chicago', 'Boston', 'Seattle', 'Austin', 'Houston', 'Dallas', 'Denver', 'Atlanta', 'Miami', 'Washington', 'Philadelphia', 'Phoenix', 'San Diego', 'San Jose', 'Palo Alto', 'Mountain View', 'Sunnyvale', 'Cupertino', 'Menlo Park', 'Redwood City', 'Portland', 'Minneapolis', 'Detroit', 'Nashville', 'Raleigh', 'Charlotte', 'Orlando', 'Tampa', 'Las Vegas', 'Salt Lake City', 'Honolulu', 'Anchorage', 'Irvine', 'Santa Clara', 'Fremont', 'Oakland', 'Berkeley', 'Pleasanton', 'Frisco', 'Plano', 'Irving', 'Bellevue', 'Redmond', 'Kirkland', 'Scottsdale', 'Jersey City', 'Princeton', 'Newark', 'Stamford', 'White Plains', 'Tysons', 'McLean', 'California', 'Texas', 'Florida', 'Massachusetts', 'Illinois', 'Washington', 'Oregon', 'Colorado', 'Georgia', 'Virginia', 'Maryland', 'Pennsylvania', 'New Jersey', 'North Carolina', 'Ohio', 'Michigan', 'Arizona', 'Nevada', 'Utah', 'Minnesota', 'Missouri', 'Tennessee', 'Indiana', 'Wisconsin', 'Connecticut', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Alabama', 'South Carolina', 'Oklahoma', 'Arkansas', 'Mississippi', 'Nebraska', 'New Mexico', 'Hawaii', 'Alaska', 'Idaho', 'Maine', 'Montana', 'North Dakota', 'South Dakota', 'Vermont', 'West Virginia', 'Wyoming', 'Delaware', 'Rhode Island', 'New Hampshire', 'District of Columbia']],
  ['CA', ['Toronto', 'Vancouver', 'Montreal', 'Calgary', 'Ottawa', 'Edmonton', 'Winnipeg', 'Quebec City', 'Halifax', 'Mississauga', 'Waterloo', 'Kitchener', 'Victoria', 'Markham', 'Richmond Hill', 'Burnaby', 'Surrey', 'Oakville', 'Brampton', 'Laval', 'Montréal', 'Ontario', 'Quebec', 'Québec', 'British Columbia', 'Alberta', 'Manitoba', 'Saskatchewan', 'Nova Scotia', 'New Brunswick', 'Newfoundland']],
  ['DE', ['Berlin', 'Munich', 'München', 'Hamburg', 'Frankfurt', 'Cologne', 'Köln', 'Stuttgart', 'Düsseldorf', 'Leipzig', 'Dresden', 'Hannover', 'Nuremberg', 'Nürnberg', 'Bremen', 'Essen', 'Dortmund', 'Bonn', 'Karlsruhe', 'Mannheim']],
  ['FR', ['Paris', 'Lyon', 'Marseille', 'Toulouse', 'Nice', 'Bordeaux', 'Lille', 'Nantes', 'Strasbourg', 'Montpellier', 'Rennes', 'Grenoble', 'Toulon', 'Aix-en-Provence']],
  ['NL', ['Amsterdam', 'Rotterdam', 'The Hague', 'Den Haag', 'Utrecht', 'Eindhoven', 'Groningen', 'Haarlem', 'Delft', 'Almere', 'Breda', 'Arnhem']],
  ['BE', ['Brussels', 'Bruxelles', 'Antwerp', 'Antwerpen', 'Ghent', 'Gent', 'Leuven', 'Liège', 'Namur', 'Brugge']],
  ['CH', ['Zürich', 'Zurich', 'Geneva', 'Genève', 'Basel', 'Bern', 'Lausanne', 'Luzern', 'Lucerne', 'Zug', 'Lugano']],
  ['AT', ['Vienna', 'Wien', 'Graz', 'Linz', 'Salzburg', 'Innsbruck']],
  ['IT', ['Rome', 'Roma', 'Milan', 'Milano', 'Turin', 'Torino', 'Florence', 'Firenze', 'Naples', 'Napoli', 'Venice', 'Venezia', 'Bologna', 'Verona', 'Genoa', 'Genova']],
  ['ES', ['Madrid', 'Barcelona', 'Valencia', 'Seville', 'Sevilla', 'Bilbao', 'Málaga', 'Malaga', 'Zaragoza', 'Alicante', 'Palma']],
  ['PT', ['Lisbon', 'Lisboa', 'Porto', 'Braga', 'Coimbra', 'Faro']],
  ['SE', ['Stockholm', 'Göteborg', 'Gothenburg', 'Malmö', 'Uppsala', 'Linköping', 'Lund']],
  ['NO', ['Oslo', 'Bergen', 'Trondheim', 'Stavanger', 'Drammen']],
  ['DK', ['Copenhagen', 'København', 'Aarhus', 'Odense', 'Aalborg']],
  ['FI', ['Helsinki', 'Espoo', 'Tampere', 'Turku', 'Oulu', 'Vantaa']],
  ['IE', ['Dublin', 'Cork', 'Galway', 'Limerick', 'Waterford']],
  ['PL', ['Warsaw', 'Warszawa', 'Kraków', 'Krakow', 'Wrocław', 'Wroclaw', 'Gdańsk', 'Gdansk', 'Poznań', 'Poznan', 'Łódź', 'Katowice']],
  ['CZ', ['Prague', 'Praha', 'Brno', 'Ostrava', 'Plzeň']],
  ['GR', ['Athens', 'Athina', 'Thessaloniki', 'Heraklion', 'Patras']],
  ['RU', ['Moscow', 'Moskva', 'Saint Petersburg', 'Sankt-Peterburg', 'Novosibirsk', 'Yekaterinburg', 'Москва', 'Санкт-Петербург']],
  ['TR', ['Istanbul', 'Ankara', 'Izmir', 'İzmir', 'Antalya', 'Bursa']],
  ['AE', ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Ras Al Khaimah', 'Fujairah', 'Al Ain']],
  ['SA', ['Riyadh', 'Jeddah', 'Dammam', 'Khobar', 'Al Khobar', 'Mecca', 'Medina']],
  ['QA', ['Doha', 'Al Wakrah', 'Lusail']],
  ['IL', ['Tel Aviv', 'Jerusalem', 'Haifa', 'Herzliya', 'Ramat Gan', 'Beersheba']],
  ['BR', ['São Paulo', 'Sao Paulo', 'Rio de Janeiro', 'Brasília', 'Brasilia', 'Belo Horizonte', 'Curitiba', 'Porto Alegre', 'Recife', 'Salvador', 'Fortaleza', 'Campinas', 'Florianópolis']],
  ['MX', ['Mexico City', 'Ciudad de México', 'CDMX', 'Guadalajara', 'Monterrey', 'Cancún', 'Cancun', 'Puebla', 'Querétaro', 'Mérida', 'Tijuana']],
  ['AR', ['Buenos Aires', 'Córdoba', 'Cordoba', 'Rosario', 'Mendoza', 'La Plata']],
  ['CL', ['Santiago', 'Valparaíso', 'Valparaiso', 'Concepción', 'Viña del Mar']],
  ['CO', ['Bogotá', 'Bogota', 'Medellín', 'Medellin', 'Cali', 'Barranquilla', 'Cartagena']],
  ['PE', ['Lima', 'Arequipa', 'Trujillo', 'Cusco']],
  ['ZA', ['Johannesburg', 'Cape Town', 'Durban', 'Pretoria', 'Sandton', 'Centurion', 'Port Elizabeth', 'Stellenbosch']],
  ['NG', ['Lagos', 'Abuja', 'Port Harcourt', 'Ibadan', 'Kano', 'Lekki', 'Ikeja']],
  ['KE', ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret']],
  ['EG', ['Cairo', 'Alexandria', 'Giza', 'New Cairo', 'Maadi']],
  ['PK', ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Peshawar', 'Multan']],
  ['BD', ['Dhaka', 'Chittagong', 'Chattogram', 'Sylhet', 'Khulna', 'Gulshan']],
  ['LK', ['Colombo', 'Kandy', 'Galle', 'Malabe', 'Dehiwala']],
  ['NP', ['Kathmandu', 'Pokhara', 'Lalitpur', 'Bhaktapur']],
  ['MM', ['Yangon', 'Mandalay', 'Naypyidaw', 'Nay Pyi Taw']],
  ['KH', ['Phnom Penh', 'Siem Reap', 'Sihanoukville']],
  ['LA', ['Vientiane', 'Luang Prabang', 'Pakse']],
  ['BN', ['Bandar Seri Begawan', 'Kuala Belait']],
  ['HU', ['Budapest', 'Debrecen', 'Szeged', 'Pécs']],
  ['RO', ['Bucharest', 'București', 'Cluj-Napoca', 'Timișoara', 'Iași', 'Brașov']],
  ['UA', ['Kyiv', 'Kiev', 'Lviv', 'Odesa', 'Odessa', 'Kharkiv', 'Dnipro']],
  ['LU', ['Luxembourg', 'Luxembourg City', 'Esch-sur-Alzette']],
  ['IS', ['Reykjavík', 'Reykjavik', 'Kópavogur']],
  ['EE', ['Tallinn', 'Tartu']],
  ['LV', ['Riga', 'Rīga', 'Jūrmala']],
  ['LT', ['Vilnius', 'Kaunas', 'Klaipėda']],
  ['MT', ['Valletta', 'Sliema', 'Birkirkara', 'Msida']],
  ['CY', ['Nicosia', 'Limassol', 'Larnaca', 'Paphos']],
  ['HR', ['Zagreb', 'Split', 'Rijeka', 'Dubrovnik']],
  ['SK', ['Bratislava', 'Košice', 'Žilina']],
  ['SI', ['Ljubljana', 'Maribor', 'Celje']],
  ['BG', ['Sofia', 'Plovdiv', 'Varna', 'Burgas']],
  ['MA', ['Casablanca', 'Rabat', 'Marrakesh', 'Marrakech', 'Tangier', 'Fès']],
  ['TN', ['Tunis', 'Sfax', 'Sousse']],
  ['GH', ['Accra', 'Kumasi', 'Tema', 'Takoradi']],
  ['ET', ['Addis Ababa', 'Adama', 'Hawassa']],
  ['TZ', ['Dar es Salaam', 'Dodoma', 'Arusha', 'Zanzibar']],
  ['UG', ['Kampala', 'Entebbe', 'Gulu']],
  ['ZW', ['Harare', 'Bulawayo']],
  ['MU', ['Port Louis', 'Ebene', 'Curepipe', 'Quatre Bornes']],
  ['OM', ['Muscat', 'Salalah', 'Sohar']],
  ['KW', ['Kuwait City', 'Hawalli', 'Salmiya', 'Al Ahmadi']],
  ['BH', ['Manama', 'Riffa', 'Muharraq', 'Seef']],
  ['JO', ['Amman', 'Irbid', 'Aqaba', 'Zarqa']],
  ['LB', ['Beirut', 'Tripoli', 'Jounieh', 'Byblos']],
  ['KZ', ['Almaty', 'Astana', 'Nur-Sultan']],
  ['UZ', ['Tashkent', 'Samarkand', 'Bukhara']],
  ['MN', ['Ulaanbaatar', 'Erdenet', 'Darkhan']],
]

// Country-code TLDs. Generic or frequently rebranded TLDs (.co, .io, .ai, .tv,
// .me, .cc, .to, .fm, .am, .ly, .gl, .sh, .ac, .so, .ws, .bz ...) are excluded.
const TLD = {
  sg: 'SG', jp: 'JP', kr: 'KR', cn: 'CN', hk: 'HK', tw: 'TW', mo: 'MO', my: 'MY', id: 'ID',
  th: 'TH', vn: 'VN', ph: 'PH', in: 'IN', au: 'AU', nz: 'NZ', uk: 'GB', us: 'US', ca: 'CA',
  de: 'DE', fr: 'FR', nl: 'NL', be: 'BE', ch: 'CH', at: 'AT', it: 'IT', es: 'ES', pt: 'PT',
  se: 'SE', no: 'NO', dk: 'DK', fi: 'FI', ie: 'IE', pl: 'PL', cz: 'CZ', gr: 'GR', ru: 'RU',
  tr: 'TR', ae: 'AE', sa: 'SA', qa: 'QA', il: 'IL', br: 'BR', mx: 'MX', ar: 'AR', cl: 'CL',
  pe: 'PE', za: 'ZA', ng: 'NG', ke: 'KE', eg: 'EG', pk: 'PK', bd: 'BD', lk: 'LK', np: 'NP',
  mm: 'MM', kh: 'KH', la: 'LA', bn: 'BN', hu: 'HU', ro: 'RO', ua: 'UA', lu: 'LU', is: 'IS',
  ee: 'EE', lv: 'LV', lt: 'LT', mt: 'MT', cy: 'CY', hr: 'HR', sk: 'SK', si: 'SI', bg: 'BG',
  ma: 'MA', tn: 'TN', gh: 'GH', et: 'ET', tz: 'TZ', ug: 'UG', zw: 'ZW', mu: 'MU', om: 'OM',
  kw: 'KW', bh: 'BH', jo: 'JO', lb: 'LB', kz: 'KZ', uz: 'UZ', mn: 'MN',
}

// Postcode formats that are distinctive enough to identify a country on their
// own when no country name is printed.
const POSTCODES = [
  // Japan: postal mark or a Japanese prefecture with a 3-4 postcode.
  [/〒\s*\d{3}[-‐−–—ー]\s*\d{4}/, 'JP', 'postcode:jp-mark'],
  [/(?:東京都|北海道|(?:京都|大阪)府|[\p{Script=Han}]{1,4}県)/u, 'JP', 'address:jp-prefecture'],
  // Korea: a 5-digit postcode on a Korean address line.
  [/(?:서울|부산|인천|대구|대전|광주|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[^\n]{0,24}\d{5}/u, 'KR', 'postcode:kr'],
  // Canada: A1A 1A1 (checked before the UK pattern, which it also resembles).
  [/\b[A-Z]\d[A-Z]\s?\d[A-Z]\d\b/i, 'CA', 'postcode:ca'],
  // United Kingdom: SW1A 1AA, EC1A 1BB, M1 1AE, B33 8TH, GIR 0AA.
  [/\b(?:GIR\s?0AA|[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2})\b/i, 'GB', 'postcode:uk'],
  // Australia: state abbreviation followed by a four digit postcode.
  [/\b(?:NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\s+\d{4}\b/, 'AU', 'postcode:au'],
  // United States: state abbreviation followed by a five digit ZIP code.
  [/\b(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\s+\d{5}(?:-\d{4})?\b/, 'US', 'postcode:us'],
  // Netherlands: 1234 AB.
  [/(?<![\dA-Za-z-])\d{4}\s?[A-Z]{2}(?![\w-])/, 'NL', 'postcode:nl'],
]

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const latinName = (name) => /^[\x20-\x7e]+$/.test(name)
const namePatterns = NAMES.map(([name, country]) => {
  const boundary = latinName(name)
    ? new RegExp(`(?<![A-Za-z])${escape(name)}(?![A-Za-z])`, 'i')
    : new RegExp(`(?<![\\p{L}])${escape(name)}(?![\\p{L}])`, 'u')
  return { name, country, re: boundary }
})
const cityPatterns = CITIES.flatMap(([country, names]) =>
  names.map((name) => ({
    name,
    country,
    re: latinName(name)
      ? new RegExp(`(?<![A-Za-z])${escape(name)}(?![A-Za-z])`, 'i')
      : new RegExp(`(?<![\\p{L}])${escape(name)}(?![\\p{L}])`, 'u'),
  })),
)

function unique(xs) {
  return [...new Set(xs.filter(Boolean))]
}

export function detectCountry(text) {
  const s = String(text ?? '').normalize('NFKC')
  if (!s) return null
  // Names that contain another country/region word are resolved first.
  if (/London,?\s*Ontario/i.test(s)) return { country: 'CA', source: 'region-name' }
  if (/New South Wales/i.test(s)) {
    const named = unique(namePatterns.filter((p) => p.re.test(s)).map((p) => p.country)).filter(
      (c) => c !== 'GB',
    )
    if (named.length <= 1 && named.every((c) => c === 'AU')) return { country: 'AU', source: 'region-name' }
  }
  if (/Northern Ireland/i.test(s)) return { country: 'GB', source: 'region-name' }
  if (/New Mexico/i.test(s)) {
    const named = unique(namePatterns.filter((p) => p.re.test(s)).map((p) => p.country)).filter(
      (c) => c !== 'MX',
    )
    if (named.length <= 1 && named.every((c) => c === 'US')) return { country: 'US', source: 'region-name' }
  }
  // 1. Explicit country names win over postcodes and cities.
  const named = unique(namePatterns.filter((p) => p.re.test(s)).map((p) => p.country))
  if (named.length === 1) return { country: named[0], source: 'country-name' }
  if (named.length > 1) return null
  // 2. Distinctive postcode formats, checked in specificity order (CA before UK).
  for (const [re, country, label] of POSTCODES) {
    if (re.test(s)) return { country, source: label }
  }
  // 3. Major city or region names (address context only).
  const city = unique(cityPatterns.filter((p) => p.re.test(s)).map((p) => p.country))
  if (city.length === 1) return { country: city[0], source: 'city' }
  return null
}

// Lines worth treating as address evidence when the address field itself is empty.
export function addressish(line) {
  const s = String(line ?? '').normalize('NFKC')
  if (!s || s.length > 160) return false
  if (/〒/.test(s)) return true
  if (/\d/.test(s)) return true
  if (/,/.test(s)) return true
  return /\b(?:street|st\.?|road|rd\.?|avenue|ave\.?|boulevard|blvd\.?|drive|dr\.?|lane|ln\.?|suite|floor|fl\.?|building|bldg|tower|plaza|parkway|highway|block|unit|room|level|jalan|jl\.?|rue|straße|strasse|via|calle|avenida)\b|丁目|番地|号室|ビル|マンション|タワー|階|로|길|동|구|시|도|市|区|県|都|道|府/u.test(s)
}

function hostOf(value) {
  const s = String(value ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/^(?:https?:\/\/|www\.)/i, '')
  const host = s.split(/[/?#\s]/)[0]
  return host.includes('.') ? host.toLowerCase() : ''
}

function tldCountries(fields) {
  const found = []
  for (const raw of [fields.website, fields.email]) {
    for (const value of String(raw ?? '').split(/\n+/)) {
      const v = value.trim()
      if (!v) continue
      let host = ''
      if (v.includes('@') && !v.includes(' ')) host = hostOf(v.split('@').at(-1) || '')
      else host = hostOf(v)
      if (!host) continue
      const labels = host.split('.').filter(Boolean)
      const last = labels.at(-1)
      if (!last || !TLD[last]) continue
      found.push({ country: TLD[last], tld: '.' + last })
    }
  }
  return found
}

function explicitPhoneCountries(phoneText) {
  const out = []
  for (const value of String(phoneText ?? '').split(/\n+/)) {
    const s = value
      .normalize('NFKC')
      .trim()
      .replace(/^tel:/i, '')
      .replace(/^00(?=\d)/, '+')
    if (!/^\+\d[\d ().-]{6,}\d$/.test(s)) continue
    let parsed
    try {
      parsed = parsePhoneNumberFromString(s, { extract: false })
    } catch {
      parsed = null
    }
    if (parsed?.country) out.push({ country: parsed.country, callingCode: parsed.countryCallingCode })
  }
  return out
}

// Return { country, source, evidence } for local phone numbers on this card, or
// null when evidence is absent or conflicting.
export function inferCountry(lines = [], fields = {}) {
  const addressLines = String(fields.address ?? '')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const extraAddress = lines
    .map((l) => String(l.text ?? '').trim())
    .filter((s) => s && addressish(s))
  const addressText = [...addressLines, ...extraAddress].join('\n')
  if (addressText) {
    const hit = detectCountry(addressText)
    if (hit)
      return {
        country: hit.country,
        source: 'address',
        evidence: [hit.source.startsWith('address:') ? hit.source : `address:${hit.source}`],
      }
  }
  const phones = explicitPhoneCountries(fields.phone)
  const phoneCountries = unique(phones.map((p) => p.country))
  if (phoneCountries.length === 1)
    return {
      country: phoneCountries[0],
      source: 'explicit-phone',
      evidence: [`phone:+${phones[0].callingCode}`],
    }
  if (phoneCountries.length > 1) return null
  const tlds = tldCountries(fields)
  const tldCountriesList = unique(tlds.map((t) => t.country))
  if (tldCountriesList.length === 1)
    return { country: tldCountriesList[0], source: 'tld', evidence: [`domain-tld:${tlds[0].tld}`] }
  // Last resort: the NANP 3-3-4 local grouping (e.g. 201.903.2227) is distinctive
  // and valid under +1. Only used when no address, explicit phone or ccTLD exists,
  // and every local number on the card fits a valid US/CA NANP number.
  const format = nanpFormat(fields.phone)
  if (format) return { country: 'US', source: 'format', evidence: ['phone-format:NANP-3-3-4'] }
  return null
}

function nanpFormat(phoneText) {
  const values = String(phoneText ?? '')
    .split(/\n+/)
    .map((v) => v.normalize('NFKC').trim().replace(/^tel:/i, ''))
    .filter(Boolean)
  if (!values.length) return null
  let hit = false
  for (const raw of values) {
    if (/^\+|^00\d/.test(raw)) continue
    if (!/^\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}$/.test(raw)) return null
    let parsed
    try {
      parsed = parsePhoneNumberFromString(raw, { defaultCountry: 'US', extract: false })
    } catch {
      parsed = null
    }
    if (!parsed?.isValid()) return null
    hit = true
  }
  return hit
}

// Convert local numbers to E.164 only when the country's numbering plan says the
// number is valid. Explicit +/00 inputs and anything that does not parse are
// returned unchanged. A local trunk zero (03..., 020...) is dropped by the parse.
export function localToInternational(phoneText, country) {
  if (!phoneText || !country) return phoneText
  const parts = String(phoneText).split(/\n+/)
  return parts
    .map((raw) => {
      const s = raw.normalize('NFKC').trim().replace(/^tel:/i, '')
      if (!s || /^\+/.test(s) || /^00\d/.test(s)) return raw
      let parsed
      try {
        parsed = parsePhoneNumberFromString(s, { defaultCountry: country, extract: false })
      } catch {
        parsed = null
      }
      if (parsed?.isValid()) return parsed.number
      return raw
    })
    .join('\n')
}
