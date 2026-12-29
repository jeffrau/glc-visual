CXX := em++
EIGEN ?= /usr/include/eigen3
JSON ?= /usr/include/nlohmann
export EM_CACHE ?= $(abspath ../build/wasm-cache)
OBJ := ../build/symmetry-obj
OUT := ../build/web/crystal-symmetry.js
LEGACY := ../build/web/swim-symmetry.js
SOURCES := catalogue orbits tensors components supercell domains reuse recover
OBJECTS := $(addprefix $(OBJ)/,$(addsuffix .o,$(SOURCES))) $(OBJ)/request.o $(OBJ)/bridge.o
FLAGS := -std=c++17 -O2 -fexceptions -DNDEBUG -I../include -isystem $(EIGEN) -isystem $(OBJ) -MMD -MP
.PHONY: all
all: $(OUT) $(LEGACY)
$(LEGACY): $(OUT)
	cp $< $@
$(OBJ):
	mkdir -p $@ "$(EM_CACHE)"
	ln -sfn "$(JSON)" $@/nlohmann
$(OBJ)/%.o: ../symmetry/%.cpp symmetry.mk | $(OBJ)
	$(CXX) $(FLAGS) -c $< -o $@
$(OBJ)/request.o: ../bindings/request.cpp symmetry.mk | $(OBJ)
	$(CXX) $(FLAGS) -c $< -o $@
$(OBJ)/bridge.o: symmetry.cpp symmetry.mk | $(OBJ)
	$(CXX) $(FLAGS) -c $< -o $@
$(OUT): $(OBJECTS) symmetry.js ../LICENSE ../licenses/moyo.txt ../licenses/vista.txt
	mkdir -p $(dir $@)
	$(CXX) -O2 -fexceptions $(OBJECTS) --no-entry -sSINGLE_FILE -sWASM_ASYNC_COMPILATION=0 \
	  -sMODULARIZE=0 -sENVIRONMENT=web,node,worker \
	  -sALLOW_MEMORY_GROWTH -sSTACK_SIZE=2MB -sEXPORTED_RUNTIME_METHODS=stringToNewUTF8,UTF8ToString -sEXPORTED_FUNCTIONS=_free -o $(OBJ)/module.js
	( echo '/*'; cat ../LICENSE ../licenses/moyo.txt ../licenses/vista.txt; echo '*/'; \
	  echo 'const crystal_symmetry = (() => {'; cat $(OBJ)/module.js symmetry.js ) >$@
-include $(OBJECTS:.o=.d)
