/** Each chapter opens on its own photograph, kept in public/photographs/chapters. */
export type Cover = {
  title: string;
  credit: string;
  /** Where the photograph comes from. */
  href: string;
  /** How far down the frame the cover's band sits, as a background position. */
  focus: string;
  /** Brightness for a photograph too light to carry the title, from 0 to 1. */
  dim?: number;
};

export const covers: Record<string, Cover> = {
  "01": {
    title: "Aurora over the southern Indian Ocean",
    credit: "NASA",
    href: "https://images.nasa.gov/details/iss040e117958",
    focus: "50% 50%",
  },
  "02": {
    title: "A Hitachi HD61700 microprocessor, top metal layer",
    credit: "Piotr433, CC0",
    href: "https://commons.wikimedia.org/wiki/File:Hitachi_HD61700_microprocessor_top_metal_die_shot.jpg",
    focus: "50% 50%",
    dim: 0.5,
  },
  "03": {
    title: "A B-2 Spirit under a tanker’s boom",
    credit: "U.S. Air Force, Senior Airman Keith James",
    href: "https://commons.wikimedia.org/wiki/File:2nd_Air_Refueling_Squadron_refuels_B-2%27s_161110-F-GV347-141.jpg",
    focus: "50% 56%",
    dim: 0.78,
  },
  "04": {
    title: "Inside the WEST tokamak",
    credit: "Christophe Roux, IRFM, CC BY 4.0",
    href: "https://commons.wikimedia.org/wiki/File:Int%C3%A9rieur_Tokamak_WEST.jpg",
    focus: "50% 50%",
    dim: 0.55,
  },
  "05": {
    title: "Mitochondria in cone photoreceptors",
    credit: "NIH Image Gallery",
    href: "https://commons.wikimedia.org/wiki/File:Cone_mitochrondia.png",
    focus: "50% 50%",
    dim: 0.72,
  },
  "06": {
    title: "A Dragon cargo ship berthed to the station",
    credit: "NASA",
    href: "https://images.nasa.gov/details/iss043e125565",
    focus: "50% 50%",
  },
  "07": {
    title: "Station solar arrays over the limb",
    credit: "NASA",
    href: "https://images.nasa.gov/details/iss056e097867",
    focus: "50% 50%",
  },
  "08": {
    title: "A fruit fly retina under the microscope",
    credit: "Guillaume Thuery, CC BY-SA 4.0",
    href: "https://commons.wikimedia.org/wiki/File:Degenerating-drosophila-retina.jpg",
    focus: "50% 45%",
    dim: 0.8,
  },
  "09": {
    title: "Dextre and Canadarm2 over city lights",
    credit: "NASA",
    href: "https://images.nasa.gov/details/iss030e048067",
    focus: "50% 50%",
  },
  "10": {
    title: "A deuterium plasma in the TFTR tokamak",
    credit: "U.S. Department of Energy",
    href: "https://commons.wikimedia.org/wiki/File:U.S._Department_of_Energy_-_Science_-_114_036_002_(14281232250).jpg",
    focus: "50% 55%",
  },
  "11": {
    title: "Orion with the Moon and a crescent Earth",
    credit: "NASA",
    href: "https://images.nasa.gov/details/art002e009567",
    focus: "50% 50%",
  },
  "12": {
    title: "An SR-71 Blackbird over snow-covered mountains",
    credit: "U.S. Air Force, Judson Brohmer",
    href: "https://commons.wikimedia.org/wiki/File:Lockheed_SR-71_Blackbird.jpg",
    focus: "50% 50%",
    dim: 0.6,
  },
  "13": {
    title: "A shuttle launch at night",
    credit: "NASA",
    href: "https://images.nasa.gov/details/KSC-00pp1806",
    focus: "50% 50%",
    dim: 0.78,
  },
  "14": {
    title: "Microplastics inside a cell",
    credit: "Denis Karimov and Iana Valova, CC BY 4.0",
    href: "https://commons.wikimedia.org/wiki/File:Microplastics_that_have_penetrated_inside_cells.png",
    focus: "50% 50%",
  },
  "15": {
    title: "The Moon above the atmosphere",
    credit: "NASA",
    href: "https://images.nasa.gov/details/iss055e000034",
    focus: "50% 20%",
  },
  "16": {
    title: "Aurora and city lights over the Midwest",
    credit: "NASA",
    href: "https://images.nasa.gov/details/iss029e012564",
    focus: "50% 50%",
  },
};
