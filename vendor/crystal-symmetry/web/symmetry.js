
  function request(input) {
    const text = Module.stringToNewUTF8(JSON.stringify(input));
    try {
      return JSON.parse(Module.UTF8ToString(Module._swim_request(text)));
    } finally {
      Module._free(text);
    }
  }
  return {version:1, request};
})();
const swim_symmetry = crystal_symmetry;
if (typeof module !== "undefined") module.exports = crystal_symmetry;
