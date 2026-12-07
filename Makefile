# AquaControl – automatizácia vývoja
# Použitie: make <príkaz>   (zoznam príkazov: make help)

NODE   ?= node
PORT   ?= 8000
SRC_DIR := data
OUT_DIR := dist

.PHONY: help run check test build clean

help: ## Zobrazí dostupné príkazy
	@echo "AquaControl – dostupné príkazy:"
	@grep -E '^[a-z]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  make %-8s %s\n", $$1, $$2}'

run: ## Spustí lokálny webový server (http://localhost:8000)
	$(NODE) scripts/serve.js $(SRC_DIR) $(PORT)

check: ## Skontroluje syntax JS a prepojenia v HTML
	$(NODE) scripts/check.js

test: ## Spustí automatizované testy
	$(NODE) --test tests/*.test.js

build: ## Pripraví súbory na nasadenie do adresára dist/
	$(NODE) scripts/build.js $(SRC_DIR) $(OUT_DIR)

clean: ## Odstráni vygenerované súbory (dist/)
	rm -rf $(OUT_DIR)
	@echo "Adresár $(OUT_DIR)/ bol odstránený."
