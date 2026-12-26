// just-bash 3.6.5 browser entry still statically imports node:zlib.
// The benchmark does not expose compression commands to the guest.
export {gunzipSync, gzipSync} from 'fflate';
export const constants = {Z_BEST_COMPRESSION:9,Z_BEST_SPEED:1,Z_DEFAULT_COMPRESSION:-1};
