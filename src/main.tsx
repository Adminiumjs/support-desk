/*
 * Mount point: which side this page is.
 *
 *   staff (hosted)          the desk (`desk/boot.tsx`)
 *   customer (hosted)       the help centre (`help/boot.tsx`), on the served key
 *   connected (baked key)   the help centre, on the baked key
 *   demo                    the desk on Hearth's sample; under `/customer/` the help centre on
 *                           Hearth's sample
 *
 * Each side is its own chunk with its own stylesheet, so neither's CSS lands
 * on the other's page.
 */
import { CONNECTED, DEMO, SURFACE_SIDE } from "./surface";

const help = SURFACE_SIDE === "customer" || (SURFACE_SIDE === null && CONNECTED) || (DEMO && window.location.pathname.includes("/customer/"));

if (help) void import("./help/boot.tsx").then((m) => m.bootHelp({ hosted: SURFACE_SIDE === "customer", demo: DEMO }));
else void import("./desk/boot.tsx").then((m) => m.bootDeskApp({ hosted: SURFACE_SIDE === "staff", demo: DEMO }));
