// Definición de la baraja francesa (52 cartas + 2 comodines)
const suits = ['hearts', 'diamonds', 'clubs', 'spades']; // Corazones, Diamantes, Tréboles, Picas
const suitSymbols = {
    'hearts': '♥',
    'diamonds': '♦',
    'clubs': '♣',
    'spades': '♠'
};

const values = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const valueNames = {
    'A': 'As',
    'J': 'Jota',
    'Q': 'Reina',
    'K': 'Rey'
};

// Estado del juego
// Mostrar mensajes al usuario en el área de mensajes
function showMessage(msg) {
    const msgDiv = document.getElementById('game-message');
    if (msgDiv) {
        msgDiv.innerHTML = msg;
    } else {
        alert(msg); // Fallback si no existe el área de mensajes
    }
}
let castleDeck = []; // Mazo de castillo (J, Q, K)
let tavernDeck = []; // Mazo de taberna (resto de cartas)
let jokers = []; // Los 2 comodines
let playerHand = [];
let currentEnemy = null;
let discardPile = [];
const MAX_HAND_SIZE = 8;

// Variable para rastrear la carta seleccionada
let selectedCards = []; // Cambiado a array para múltiples selecciones
let gameState = 'idle'; // 'idle', 'playerTurn', 'enemyAttack'
let requiredDiscard = 0; // Cuánto daño debe bloquear el jugador
let playerDefense = 0; // Defensa acumulada del jugador
let skipAutoSpawn = false; // Flag para evitar spawnear enemigo inmediatamente tras su derrota
// Control de audio global
let soundEnabled = true;

// Sistema de audio
const sounds = {
    cardPlay: createBeep(440, 0.1, 'sine'),
    cardSelect: createBeep(330, 0.05, 'sine'),
    damage: createBeep(220, 0.2, 'square'),
    spawn: createBeep(780, 0.09, 'triangle'),
    victory: createBeep(523, 0.3, 'sine'),
    defeat: createBeep(165, 0.5, 'sawtooth')
};

// Crear sonidos simples con Web Audio API
function createBeep(frequency, duration, type = 'sine') {
    return function() {
        if (!soundEnabled) return;
        try {
            const audioContext = new (window.AudioContext || window.webkitAudioContext)();
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();
            
            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);
            
            oscillator.frequency.value = frequency;
            oscillator.type = type;
            
            gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + duration);
            
            oscillator.start(audioContext.currentTime);
            oscillator.stop(audioContext.currentTime + duration);
        } catch (e) {
            // Silenciar errores de audio en navegadores que no lo soporten
        }
    };
}

// Clase para representar una carta
class Card {
    constructor(suit, value, isJoker = false) {
        this.suit = suit;
        this.value = value;
        this.isJoker = isJoker;
        this.color = (suit === 'hearts' || suit === 'diamonds') ? 'red' : 'black';
        
        // Asignar ataque y vida a las cartas de la realeza
        if (value === 'J') {
            this.attack = 10;
            this.health = 20;
            this.maxHealth = 20;
        } else if (value === 'Q') {
            this.attack = 15;
            this.health = 30;
            this.maxHealth = 30;
        } else if (value === 'K') {
            this.attack = 20;
            this.health = 40;
            this.maxHealth = 40;
        } else {
            this.attack = 0;
            this.health = 0;
            this.maxHealth = 0;
        }
    }

    getDisplayValue() {
        if (this.isJoker) {
            return 'JOKER';
        }
        return this.value;
    }

    getDisplaySuit() {
        if (this.isJoker) {
            return '🃏';
        }
        return suitSymbols[this.suit];
    }
    
    // Obtener valor numérico de la carta para calcular daño
    getNumericValue() {
        if (this.isJoker) {
            return 0; // Los comodines tienen valor especial
        }
        if (this.value === 'A') return 1;
        if (this.value === 'J') return 11;
        if (this.value === 'Q') return 12;
        if (this.value === 'K') return 13;
        return parseInt(this.value);
    }

    toString() {
        if (this.isJoker) {
            return 'Comodín';
        }
        return `${this.getDisplayValue()}${this.getDisplaySuit()}`;
    }
}

// Valor efectivo utilizado cuando se juega una carta (J/Q/K usan su propiedad `attack`)
function getPlayValue(card) {
    if (!card) return 0;
    if (card.isJoker) return 0;
    if (card.value === 'J' || card.value === 'Q' || card.value === 'K') {
        // Usar el valor de ataque actual definido en la carta (10/15/20 por defecto).
        // Usar typeof check para respetar valores 0 si fueron reducidos por efectos.
        return (typeof card.attack === 'number') ? card.attack : card.getNumericValue();
    }
    return card.getNumericValue();
}

// Crear la baraja completa y separarla
// Robar el siguiente enemigo del mazo de castillo
// Robar cartas del mazo de taberna para la mano del jugador
// Habilitar o deshabilitar el botón de jugar carta
function updatePlayButton() {
    const playBtn = document.getElementById('play-card');
    if (!playBtn) return;
    if (gameState === 'playerTurn') {
        playBtn.textContent = 'Jugar Carta';
        playBtn.disabled = !(selectedCards.length > 0);
    } else if (gameState === 'enemyAttack') {
        // Durante la fase de ataque, el botón principal actúa como 'Descartar'.
        // Los comodines pueden seleccionarse pero valen 0; habilitar solo si hay al menos
        // una carta no comodín seleccionada con valor > 0 (usar getPlayValue para J/Q/K).
        playBtn.textContent = 'Descartar';
        const nonJokerTotal = selectedCards
            .filter(c => !c.isJoker)
            .reduce((sum, c) => sum + getPlayValue(c), 0);
        playBtn.disabled = nonJokerTotal <= 0;
    } else {
        playBtn.textContent = 'Jugar Carta';
        playBtn.disabled = true;
    }
}
function drawFromTavern(count) {
    const cards = [];
    while (count > 0 && tavernDeck.length > 0) {
        cards.push(tavernDeck.shift());
        count--;
    }
    return cards;
}
function drawEnemy() {
    if (castleDeck.length > 0) {
        return castleDeck.shift();
    } else {
        return null;
    }
}

// Asegura que haya un enemigo presente; si no quedan, declara victoria.
function ensureEnemyOrVictory() {
    if (currentEnemy) return true;
    if (castleDeck.length > 0) {
        currentEnemy = drawEnemy();
        if (currentEnemy) {
            showMessage(`Nuevo enemigo: ${currentEnemy.toString()}`);
            try { showSpawnEffect(currentEnemy); } catch (e) {}
            updateUI();
            return true;
        }
    }

    // No quedan enemigos: declarar victoria inmediata
    const jokersLeft = jokers ? jokers.length : 0;
    let victoryType = 'Victoria de Bronce';
    if (jokersLeft === 2) victoryType = 'Victoria de Oro';
    else if (jokersLeft === 1) victoryType = 'Victoria de Plata';
    celebrateVictory();
    showVictoryModal(victoryType, jokersLeft);
    return false;
}
function createDecks() {
    const castle = [];
    const tavern = [];
    const jokerCards = [];
    
    // Crear cartas normales
    for (let suit of suits) {
        for (let value of values) {
            const card = new Card(suit, value);
            // Las J, Q, K van al mazo de castillo
            if (value === 'J' || value === 'Q' || value === 'K') {
                castle.push(card);
            } else {
                // El resto va al mazo de taberna
                tavern.push(card);
            }
        }
    }
    
    // Crear 2 comodines
    jokerCards.push(new Card(null, null, true));
    jokerCards.push(new Card(null, null, true));
    
    return {
        castle: shuffleDeck(castle), // Barajar el mazo de castillo
        tavern: shuffleDeck(tavern), // Barajar el mazo de taberna
        jokers: jokerCards
    };
}

// Barajar el mazo
function shuffleDeck(deck) {
    const shuffled = [...deck];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

// Lógica principal para jugar carta
function playPlayerCard() {
    if (gameState !== 'playerTurn') return;

    if (selectedCards.length === 0) {
        showMessage('Selecciona una carta para jugar');
        return;
    }

    // Nota: permitimos combos de varias cartas (mismo valor) cuyos valores sumen <= 10.
    // Las reglas específicas se validan más abajo según si hay comodines o no.

    // Determinar si hay comodín, ases (A) o cartas normales
    const jokerSelected = selectedCards.some(c => c.isJoker);
    const nonJokerCards = selectedCards.filter(c => !c.isJoker);

    // Efecto especial: jugar un comodín solo
    if (selectedCards.length === 1 && selectedCards[0].isJoker) {
        // Sonar y ejecutar efecto: descartar toda la mano y robar hasta `MAX_HAND_SIZE` del mazo de taberna
        try { sounds.cardPlay(); } catch (e) {}

        // Mover toda la mano al descarte
        while (playerHand.length > 0) {
            discardPile.push(playerHand.shift());
        }

        // Eliminar el comodín jugado de la lista `jokers` si está allí
        const jokerCard = selectedCards[0];
        const jidx = jokers.indexOf(jokerCard);
        if (jidx > -1) jokers.splice(jidx, 1);

        // Limpiar selección
        selectedCards = [];

        // Robar hasta MAX_HAND_SIZE cartas del mazo de taberna
        const toDraw = Math.min(MAX_HAND_SIZE, tavernDeck.length);
        const drawn = drawFromTavern(toDraw);
        playerHand = playerHand.concat(drawn);

        showMessage(`Comodín jugado: descartaste tu mano y robaste ${drawn.length} carta(s)`);
        updateUI();
        return;
    }

    if (nonJokerCards.length === 0) {
        showMessage('Selecciona una carta válida');
        return;
    }

    // VALIDACIÓN DE SELECCIÓN: comodín vs combos
    if (jokerSelected) {
        // Solo permitido: comodín solo, o comodín + 1 carta
        if (selectedCards.length > 2) {
            showMessage('Solo puedes jugar un comodín solo o con una carta');
            return;
        }
        if (selectedCards.length === 2 && nonJokerCards.length !== 1) {
            showMessage('Combinación inválida con comodín');
            return;
        }
    } else {
        // Sin comodín: si hay más de 1 carta, normalmente deben tener el mismo valor y suma <= 10
        // EXCEPCIÓN: A + otra carta (mascota) está permitida y no entra en la regla de "mismo valor".
        if (nonJokerCards.length > 1) {
            const vals = nonJokerCards.map(c => c.value);
            const allSame = vals.every(v => v === vals[0]);
            const sumVal = nonJokerCards.reduce((s, c) => s + getPlayValue(c), 0);

            const isPetCombo = (nonJokerCards.length === 2 && vals.includes('A'));

            if (!allSame && !isPetCombo) {
                showMessage('Las cartas del combo deben tener el mismo valor');
                return;
            }

            // Solo aplicar la restricción de suma <= 10 para combos del mismo valor
            if (allSame && sumVal > 10) {
                showMessage('La suma de valores del combo no puede superar 10');
                return;
            }
        }
    }

    // Preparar mensajes de efecto
    const effectMessages = [];

    // Calcular valores combinados (soporta 1 carta o 2 cartas si una es As o un comodín)
    const totalValue = selectedCards.reduce((sum, c) => sum + getPlayValue(c), 0);
    const playedSuits = nonJokerCards.map(c => c.suit).filter(Boolean);
    const uniqueSuits = [...new Set(playedSuits)];

    // Calcular inmunidades por palo (el comodín anula la inmunidad)
    const suitBlocked = {};
    uniqueSuits.forEach(suit => {
        suitBlocked[suit] = !!(currentEnemy && currentEnemy.suit && currentEnemy.suit === suit && !jokerSelected);
    });

    // Calcular daño base y aplicar efecto de tréboles si corresponde (una sola vez incluso si hay dos tréboles)
    let damage = totalValue;
    if (uniqueSuits.includes('clubs')) {
        if (!suitBlocked['clubs']) {
            damage = totalValue * 2;
            effectMessages.push('Doble daño (tréboles)');
        } else {
            effectMessages.push('Doble daño bloqueado por inmunidad');
        }
    }

    // Aplicar daño base al enemigo si existe (guardar vida previa para regla "Precisión")
    let prevEnemyHealth = null;
    if (currentEnemy) {
        prevEnemyHealth = currentEnemy.health;
        currentEnemy.health -= damage;
        sounds.damage();
        effectMessages.unshift(`Infliges ${damage} de daño a ${currentEnemy.toString()}`);
    }

    // Aplicar efectos por cada palo único (usar el `totalValue` para los cálculos)
    uniqueSuits.forEach(suit => {
        if (suitBlocked[suit]) {
            effectMessages.push(`Efecto de ${suit} bloqueado por inmunidad`);
            return;
        }

        switch (suit) {
            case 'hearts':
                if (discardPile.length > 0) {
                    const count = totalValue;
                    const available = Math.min(count, discardPile.length);
                    let moved = 0;
                    for (let i = 0; i < available; i++) {
                        const recovered = discardPile.pop();
                        tavernDeck.unshift(recovered);
                        moved++;
                    }
                    effectMessages.push(`Mueves ${moved} carta(s) del descarte al mazo de taberna (desde la cima)`);
                } else {
                    effectMessages.push('No hay cartas en el descarte para mover');
                }
                break;
            case 'diamonds':
                {
                    const selectedInHand = selectedCards.filter(c => playerHand.indexOf(c) > -1).length;
                    const effectiveHandAfterPlay = playerHand.length - selectedInHand;
                    const space = MAX_HAND_SIZE - effectiveHandAfterPlay;

                    if (space <= 0) {
                        effectMessages.push('Mano llena: no puedes robar cartas');
                    } else {
                        const toDraw = Math.min(totalValue, space);
                        const drawn = drawFromTavern(toDraw);
                        if (drawn.length > 0) {
                            playerHand = playerHand.concat(drawn);
                            effectMessages.push(`Roba ${drawn.length} carta(s)`);
                        } else {
                            effectMessages.push('No hay cartas para robar en la taberna');
                        }
                    }
                }
                break;
            case 'spades':
                if (currentEnemy) {
                    const beforeAttack = currentEnemy.attack || 0;
                    currentEnemy.attack = Math.max(0, beforeAttack - totalValue);
                    const reduced = beforeAttack - currentEnemy.attack;
                    effectMessages.push(`Reduces ${reduced} de ataque a ${currentEnemy.toString()}`);
                    updateUI();
                } else {
                    effectMessages.push('No hay enemigo al que reducir ataque');
                }
                break;
            default:
                break;
        }
    });

    // Mover cartas jugadas al descarte (si estaban en la mano)
    selectedCards.forEach(card => {
        const idx = playerHand.indexOf(card);
        if (idx > -1) {
            const removed = playerHand.splice(idx, 1)[0];
            discardPile.push(removed);
            // Si era comodín que estaba en `jokers` (posible si el jugador jugó desde allí), eliminarlo
            if (removed.isJoker) {
                const jidx = jokers.indexOf(removed);
                if (jidx > -1) jokers.splice(jidx, 1);
            }
        } else {
            // Si por alguna razón la carta no está en la mano, agregar igual al descarte
            discardPile.push(card);
            if (card.isJoker) {
                const jidx = jokers.indexOf(card);
                if (jidx > -1) jokers.splice(jidx, 1);
            }
        }
    });
    selectedCards = [];

    // Si el enemigo muere
    if (currentEnemy && currentEnemy.health <= 0) {
        sounds.victory();
        const defeatedName = currentEnemy.toString();

        // Regla 'Precisión': si el daño aplicado fue exactamente igual a la vida previa,
        // enviar el enemigo a la cima del mazo de taberna en lugar del descarte.
        const wasPrecision = (typeof prevEnemyHealth === 'number' && damage === prevEnemyHealth);
        if (wasPrecision) {
            // Efecto visual de precisión antes de mover la carta al mazo de taberna
            try { showMoveEffect(currentEnemy, 'tavern-deck', '¡PRECISIÓN!'); } catch (e) {}
            tavernDeck.unshift(currentEnemy);
            showMessage(`Derrotaste a ${defeatedName}! (Precisión) Fue enviada a la cima de la taberna.`);
        } else {
            try { showMoveEffect(currentEnemy, 'discard-pile', '¡DESCARTE!'); } catch (e) {}
            discardPile.push(currentEnemy);
            showMessage(`Derrotaste a ${defeatedName}! Fue enviado al descarte.`);
        }

        currentEnemy = null;

        // Intentar asegurar un enemigo antes de dar el turno al jugador; si no hay, se declarará victoria
        const enemyAvailable = ensureEnemyOrVictory();
        if (!enemyAvailable) return; // victory modal shown inside helper

        // Dar el turno al jugador
        gameState = 'playerTurn';
        showMessage(`Derrotaste a ${defeatedName}! Nuevo enemigo: ${currentEnemy.toString()}. Es tu turno.`);
        updateUI();
        return;
    }

    // Mostrar resumen de efectos (si no hubo muerte inmediata) — combinar mensajes
    if (effectMessages.length > 0 && (!currentEnemy || currentEnemy.health > 0)) {
        showMessage(effectMessages.join(' · '));
    }

    // No recargar la mano automáticamente: solo las cartas de diamonds hacen robar.
    updateUI();

    // Lógica de ataque del enemigo: si el enemigo sigue con vida y tiene ataque, iniciar fase de ataque
    if (currentEnemy && currentEnemy.health > 0) {
        const enemyAttackValue = currentEnemy.attack || 0;
        if (enemyAttackValue > 0) {
            // Si el jugador no tiene cartas ni comodines, derrota inmediata
            if (playerHand.length === 0 && (!jokers || jokers.length === 0)) {
                gameOver('Te quedaste sin cartas ni comodines. Has sido derrotado.');
                return;
            }
            requiredDiscard = enemyAttackValue;
            gameState = 'enemyAttack';
            showMessage(`¡${currentEnemy.toString()} ataca! Descarta cartas por un total de ${requiredDiscard} para bloquear.`);
            updateUI();
            return; // esperar a que el jugador descarte
        } else {
            // Si el enemigo no tiene valor de ataque, volver al turno del jugador
            gameState = 'playerTurn';
            requiredDiscard = 0;
            showMessage('El enemigo no ataca. Juega otra carta.');
        }
    }

    // Condición de derrota: si el jugador se queda sin mano y sin comodines
    if (playerHand.length === 0 && (!jokers || jokers.length === 0)) {
        gameOver('Te quedaste sin cartas ni comodines. Has sido derrotado.');
        return;
    }
}

// Wrapper para el botón "Jugar Carta"
function playCard() {
    if (gameState === 'enemyAttack') {
        // Durante enemyAttack el botón principal realiza el descarte (los comodines no se juegan desde aquí)
        discardCards();
    } else {
        playPlayerCard();
    }
}

// Función para jugar un comodín desde el botón (debajo de los comodines)
function playJokerButton() {
    if (!jokers || jokers.length === 0) {
        showMessage('No tienes comodines para jugar');
        return;
    }
    try { sounds.cardPlay(); } catch (e) {}

    // Descartar toda la mano
    while (playerHand.length > 0) {
        discardPile.push(playerHand.shift());
    }

    // El comodín se elimina del juego (no va al descarte)
    const playedJoker = jokers.shift();

    // Robar hasta MAX_HAND_SIZE del mazo de taberna
    const toDraw = Math.min(MAX_HAND_SIZE, tavernDeck.length);
    const drawn = drawFromTavern(toDraw);
    playerHand = playerHand.concat(drawn);

    showMessage(`Comodín jugado: descartaste tu mano y robaste ${drawn.length} carta(s)`);
    updateUI();
}
// Descartar cartas para defenderse
function discardCards() {
    if (selectedCards.length === 0) return;

    // Solo contar cartas que estén en la mano y no sean comodines
    const discardable = selectedCards.filter(c => playerHand.indexOf(c) > -1 && !c.isJoker);
    if (discardable.length === 0) {
        showMessage('Selecciona cartas válidas para descartar (no comodines)');
        return;
    }

    const totalValue = discardable.reduce((sum, card) => sum + getPlayValue(card), 0);

    if (totalValue < requiredDiscard) {
        showMessage(`Necesitas descartar más cartas. Llevas: ${totalValue}/${requiredDiscard}`);
        return;
    }
    
    sounds.cardPlay();
    
    // Descartar solo las cartas válidas (las que están en la mano)
    discardable.forEach(card => {
        const cardIndex = playerHand.indexOf(card);
        if (cardIndex > -1) {
            discardPile.push(playerHand.splice(cardIndex, 1)[0]);
        }
    });
    
    console.log(`Descartaste ${selectedCards.length} cartas con valor total: ${totalValue}`);
    // Limpiar selección por completo
    selectedCards = [];
    
    // Comprobar derrota: si no quedan cartas en mano ni comodines
    if (playerHand.length === 0 && (!jokers || jokers.length === 0)) {
        gameOver('Te quedaste sin cartas ni comodines.');
        return;
    }
    
    // Volver al turno del jugador
    setTimeout(() => {
        gameState = 'playerTurn';
        showMessage('Ataque bloqueado. Juega una carta');
        updateUI();
    }, 1000);
}

// Mostrar modal de game over
function gameOver(message) {
    gameState = 'idle';
    sounds.defeat();
    document.getElementById('defeat-message').textContent = message;
    const gom = document.getElementById('game-over-modal');
    if (gom) {
        gom.classList.add('show');
        // fallback inline style in case CSS class is overridden
        gom.style.display = 'flex';
        gom.style.zIndex = 10050;
    }
    console.log('Game Over:', message);
}

// Reintentar el juego
function retryGame() {
    const gom = document.getElementById('game-over-modal');
    if (gom) {
        gom.classList.remove('show');
        gom.style.display = 'none';
        try { gom.style.zIndex = ''; } catch (e) {}
    }
    startGame();
}

// Mostrar modal de victoria con confetti
function showVictoryModal(victoryType, jokersLeft) {
    // Evitar duplicados
    const existing = document.getElementById('victory-modal');
    if (existing) existing.remove();

    // Overlay (añadir clase para estilos personalizados)
    const overlay = document.createElement('div');
    overlay.id = 'victory-modal';
    overlay.className = 'modal show victory-overlay';

    // Modal content (victory) con clase específica para estilizar
    const box = document.createElement('div');
    box.className = 'modal-content victory victory-box';

    // Header con icono decorativo
    const header = document.createElement('div');
    header.className = 'modal-header victory-header';
    const h = document.createElement('h2');
    h.textContent = '¡Victoria!';
    const crown = document.createElement('div');
    crown.className = 'victory-crown';
    crown.textContent = '🏆';
    header.appendChild(crown);
    header.appendChild(h);

    // Body
    const body = document.createElement('div');
    body.className = 'modal-body';

    // Mostrar tipo de victoria (Oro/Plata/Bronce) y número de comodines en la insignia
    const typeBadge = document.createElement('div');
    typeBadge.className = 'victory-type';
    // Añadir clase según tipo para el fondo (gold/silver/bronze)
    if (victoryType && victoryType.toLowerCase().includes('oro')) {
        typeBadge.classList.add('gold');
    } else if (victoryType && victoryType.toLowerCase().includes('plata')) {
        typeBadge.classList.add('silver');
    } else {
        typeBadge.classList.add('bronze');
    }
    typeBadge.textContent = `${victoryType} — Comodines: ${jokersLeft}`;

    const p = document.createElement('p');
    p.className = 'victory-text';
    p.textContent = `Gracias por jugar.`;

    const icons = document.createElement('div');
    icons.className = 'victory-icons';
    icons.textContent = '👑 ✨ 🏆 ✨ 👑';

    body.appendChild(typeBadge);
    body.appendChild(p);
    body.appendChild(icons);

    // Footer: botón 'Volver a Jugar' y cerrar
    const footer = document.createElement('div');
    footer.className = 'modal-footer';

    const replayBtn = document.createElement('button');
    replayBtn.id = 'replayVictoryBtn';
    replayBtn.className = 'btn btn-check';
    replayBtn.textContent = 'Volver a Jugar';
    replayBtn.addEventListener('click', () => {
        try { overlay.remove(); } catch (e) {}
        startGame();
    });

    const closeBtn = document.createElement('button');
    closeBtn.id = 'closeVictoryBtn';
    closeBtn.className = 'btn btn-reset';
    closeBtn.textContent = 'Cerrar';
    closeBtn.addEventListener('click', () => overlay.remove());

    footer.appendChild(replayBtn);
    footer.appendChild(closeBtn);

    box.appendChild(header);
    box.appendChild(body);
    box.appendChild(footer);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
}

// Confetti sencillo: crear elementos y animar
function celebrateVictory() {
    try {
        sounds.victory();
    } catch (e) {}
    const colors = ['#FFD700', '#FF6B6B', '#6BCB77', '#4D96FF', '#C78CFF'];
    const confettiCount = 36;
    for (let i = 0; i < confettiCount; i++) {
        const c = document.createElement('div');
        c.className = 'confetti-piece';
        const size = Math.floor(Math.random() * 10) + 6;
        Object.assign(c.style, {
            position: 'fixed',
            left: Math.random() * 100 + '%',
            top: '-10%',
            width: `${size}px`,
            height: `${size * 0.6}px`,
            background: colors[Math.floor(Math.random() * colors.length)],
            opacity: 0.95,
            transform: `rotate(${Math.random() * 360}deg)`,
            zIndex: 9998,
            borderRadius: '2px'
        });

        document.body.appendChild(c);

        const duration = 2000 + Math.random() * 2000;
        c.animate([
            { transform: c.style.transform, top: '-10%', opacity: 1 },
            { transform: `translateY(${window.innerHeight + 100}px) rotate(${Math.random() * 720}deg)`, top: '100%', opacity: 0 }
        ], { duration: duration, easing: 'cubic-bezier(.2,.7,.2,1)' });

        setTimeout(() => c.remove(), duration + 200);
    }
}

// Efecto visual para mover la carta enemiga desde el area actual hacia un destino (por id)
function showMoveEffect(enemyCardObj, targetId = 'tavern-deck', badgeText = '¡PRECISIÓN!') {
    try { sounds.victory(); } catch (e) {}
    const fromEl = document.getElementById('current-enemy');
    const toEl = document.getElementById(targetId);
    if (!fromEl || !toEl) return;

    // Clonar representación rápida de la carta
    const clone = document.createElement('div');
    clone.className = 'precision-card-clone';
    clone.textContent = enemyCardObj ? enemyCardObj.toString() : '';
    document.body.appendChild(clone);

    const fromRect = fromEl.getBoundingClientRect();
    const toRect = toEl.getBoundingClientRect();

    // Posicionar clone sobre el enemigo
    Object.assign(clone.style, {
        position: 'fixed',
        left: `${fromRect.left + fromRect.width/2 - 50}px`,
        top: `${fromRect.top + fromRect.height/2 - 36}px`,
        width: '100px',
        height: '72px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10001,
        borderRadius: '8px',
        background: 'linear-gradient(180deg,#fff9ee,#fff2d6)',
        border: '1px solid rgba(0,0,0,0.08)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
        fontWeight: '700',
        color: '#222'
    });

    const dx = (toRect.left + toRect.width/2) - (fromRect.left + fromRect.width/2);
    const dy = (toRect.top + toRect.height/2) - (fromRect.top + fromRect.height/2);

    clone.animate([
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.6)`, opacity: 0.95 }
    ], { duration: 700, easing: 'cubic-bezier(.2,.9,.3,1)' });

    // Badge
    const badge = document.createElement('div');
    badge.className = 'precision-badge';
    badge.textContent = badgeText;
    document.body.appendChild(badge);
    Object.assign(badge.style, {
        position: 'fixed',
        left: `${fromRect.left + fromRect.width/2 - 60}px`,
        top: `${fromRect.top - 34}px`,
        zIndex: 10002
    });
    badge.animate([
        { opacity: 0, transform: 'translateY(8px) scale(.96)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' },
        { opacity: 0, transform: 'translateY(-10px) scale(.96)' }
    ], { duration: 900, easing: 'cubic-bezier(.2,.9,.3,1)' });

    setTimeout(() => {
        clone.remove();
        badge.remove();
        // Destacar mazo destino
        toEl.classList.add('flash-highlight');
        setTimeout(() => toEl.classList.remove('flash-highlight'), 700);
    }, 850);
}

// Efecto de aparición: anima la carta desde el mazo de castillo hacia el area de enemigo
function showSpawnEffect(enemyCardObj, badgeText = '¡ENEMIGO!') {
    try { sounds.spawn(); } catch (e) {}
    const fromEl = document.getElementById('castle-deck');
    const toEl = document.getElementById('current-enemy');
    if (!fromEl || !toEl) return;

    const clone = document.createElement('div');
    clone.className = 'precision-card-clone';
    clone.textContent = enemyCardObj ? enemyCardObj.toString() : '';
    document.body.appendChild(clone);

    const fromRect = fromEl.getBoundingClientRect();
    const toRect = toEl.getBoundingClientRect();
    Object.assign(clone.style, {
        position: 'fixed',
        left: `${fromRect.left + fromRect.width/2 - 50}px`,
        top: `${fromRect.top + fromRect.height/2 - 36}px`,
        width: '100px',
        height: '72px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10001,
        borderRadius: '8px',
        background: 'linear-gradient(180deg,#fff9ee,#fff2d6)',
        border: '1px solid rgba(0,0,0,0.08)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
        fontWeight: '700',
        color: '#222'
    });

    const dx = (toRect.left + toRect.width/2) - (fromRect.left + fromRect.width/2);
    const dy = (toRect.top + toRect.height/2) - (fromRect.top + fromRect.height/2);

    clone.animate([
        { transform: 'translate(0,0) scale(.8)', opacity: 0.95 },
        { transform: `translate(${dx}px, ${dy}px) scale(1)`, opacity: 1 }
    ], { duration: 700, easing: 'cubic-bezier(.2,.9,.3,1)' });

    const badge = document.createElement('div');
    badge.className = 'precision-badge';
    badge.textContent = badgeText;
    document.body.appendChild(badge);
    Object.assign(badge.style, {
        position: 'fixed',
        left: `${fromRect.left + fromRect.width/2 - 60}px`,
        top: `${fromRect.top - 34}px`,
        zIndex: 10002
    });
    badge.animate([
        { opacity: 0, transform: 'translateY(8px) scale(.96)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' },
        { opacity: 0, transform: 'translateY(-10px) scale(.96)' }
    ], { duration: 900, easing: 'cubic-bezier(.2,.9,.3,1)' });

    setTimeout(() => {
        clone.remove();
        badge.remove();
        toEl.classList.add('flash-highlight');
        setTimeout(() => toEl.classList.remove('flash-highlight'), 700);
    }, 850);
}

// Mostrar modal de descartes
function showDiscardModal() {
    if (discardPile.length === 0) {
        showMessage('No hay cartas descartadas');
        return;
    }
    
    const discardList = document.getElementById('discard-list');
    discardList.innerHTML = '';
    
    // Mostrar cartas en orden (las más recientes primero)
    for (let i = discardPile.length - 1; i >= 0; i--) {
        renderCard(discardPile[i], discardList, false, false);
    }
    
    document.getElementById('discard-modal').classList.add('show');
}

// Cerrar modal de descartes
function closeDiscardModal() {
    document.getElementById('discard-modal').classList.remove('show');
}

// Renderizar una carta en el DOM
function renderCard(card, container, clickable = false, showStats = false) {
    const cardElement = document.createElement('div');
    cardElement.className = `card ${card.isJoker ? 'joker' : card.color}`;
    // Guardar referencia directa al objeto carta para facilitar la búsqueda en el DOM
    cardElement._cardRef = card;

    // Marcar visualmente las cartas enemigas para estilos especiales
    if (showStats) {
        cardElement.classList.add('enemy-card');
    }

    // Contenedor para valor y palo grandes
    const bigValue = document.createElement('div');
    bigValue.className = 'card-big-value';
    bigValue.textContent = card.getDisplayValue();

    const bigSuit = document.createElement('div');
    bigSuit.className = 'card-big-suit';
    bigSuit.textContent = card.getDisplaySuit();

    cardElement.appendChild(bigValue);
    cardElement.appendChild(bigSuit);

    // Mostrar estadísticas si es un enemigo (J, Q, K)
    if (showStats && card.health > 0) {
        const statsDiv = document.createElement('div');
        statsDiv.className = 'card-stats-large';
        statsDiv.innerHTML = `
            <span class="card-stat-life">❤️ ${card.health}/${card.maxHealth}</span>
            <span class="card-stat-attack">⚔️ ${card.attack}</span>
        `;
        cardElement.appendChild(statsDiv);
    }
    
    if (clickable) {
        cardElement.addEventListener('click', () => {
            if (gameState === 'playerTurn' || gameState === 'enemyAttack') {
                if (gameState === 'playerTurn') {
                    // En turno del jugador: permitir seleccionar/deseleccionar varias cartas.
                    const cardIdx = selectedCards.indexOf(card);
                    if (cardIdx > -1) {
                        selectedCards.splice(cardIdx, 1);
                    } else {
                        selectedCards.push(card);
                    }
                } else {
                    // Fase de ataque del enemigo: permitir seleccionar comodines y cartas normales.
                    // Los comodines valen 0 para el cálculo del descarte.
                    const cardIdx = selectedCards.indexOf(card);
                    if (cardIdx > -1) {
                        selectedCards.splice(cardIdx, 1);
                    } else {
                        selectedCards.push(card);
                    }
                }

                // Actualizar visualmente las cartas seleccionadas
                const allCards = container.querySelectorAll('.card');
                allCards.forEach(c => c.classList.remove('selected'));
                selectedCards.forEach(selCard => {
                    const cardDivs = Array.from(container.querySelectorAll('.card'));
                    const match = cardDivs.find(d => d._cardRef === selCard);
                    if (match) match.classList.add('selected');
                });
                sounds.cardSelect();

                if (gameState === 'playerTurn') {
                    // Mostrar mensaje de carta seleccionada y efecto (preview)
                    let jokerSelected = selectedCards.some(c => c.isJoker);
                    let preview = '';

                    // Si hay múltiples cartas (combo) y no hay comodín, mostrar la combinación válida
                    const nonJokers = selectedCards.filter(c => !c.isJoker);
                    const aceSelected = nonJokers.some(c => c.value === 'A');

                    if (selectedCards.length >= 2 && !jokerSelected && nonJokers.length >= 1) {
                        const vals = nonJokers.map(c => c.value);
                        const allSame = vals.every(v => v === vals[0]);
                        const totalValue = selectedCards.reduce((s, c) => s + getPlayValue(c), 0);
                        // Caso 1: combo clásico (mismo valor, suma <= 10)
                        if (allSame && totalValue <= 10) {
                            // Mostrar las cartas del combo
                            selectedCards.forEach(c => {
                                if (c.isJoker) {
                                    preview += ` <span style='display:inline-block;padding:2px 8px;border-radius:6px;background:#f3e6ff;border:1px solid #a0a;font-size:1.1em;vertical-align:middle;'><b style='color:#a0a;font-size:1.2em;'>🃏</b></span>`;
                                } else {
                                    preview += ` <span style='display:inline-block;padding:2px 8px;border-radius:6px;background:#fff3d1;border:1px solid #e2b200;font-size:1.1em;vertical-align:middle;'><b style='color:#222;font-size:1.2em;'>${c.toString()}</b></span>`;
                                }
                            });

                            // Efectos combinados (una vez por palo)
                            const suits = [...new Set(nonJokers.map(c => c.suit).filter(Boolean))];
                            let effectsList = [];
                            suits.forEach(s => {
                                let blocked = currentEnemy && currentEnemy.suit && currentEnemy.suit === s && !jokerSelected;
                                switch (s) {
                                    case 'hearts': effectsList.push(blocked ? '<s>Recupera cartas</s>' : 'Recupera cartas'); break;
                                    case 'diamonds': effectsList.push(blocked ? '<s>Roba cartas</s>' : 'Roba cartas'); break;
                                    case 'clubs': effectsList.push(blocked ? '<s>Doble daño</s>' : 'Doble daño'); break;
                                    case 'spades': effectsList.push(blocked ? '<s>Reduce ataque</s>' : 'Reduce ataque'); break;
                                    default: break;
                                }
                            });
                            preview += ` <span style='margin-left:8px;vertical-align:middle;color:#444;'>Valor combinado: ${totalValue} · ${effectsList.join(' · ')}</span>`;
                            showMessage(preview);
                        // Caso 2: mascota (As + otra carta) — permitir exactamente 2 cartas y al menos una A
                        } else if (nonJokers.length === 2 && (nonJokers[0].value === 'A' || nonJokers[1].value === 'A')) {
                            // Mostrar las dos cartas (incluye A + A)
                            selectedCards.forEach(c => {
                                if (c.isJoker) {
                                    preview += ` <span style='display:inline-block;padding:2px 8px;border-radius:6px;background:#f3e6ff;border:1px solid #a0a;font-size:1.1em;vertical-align:middle;'><b style='color:#a0a;font-size:1.2em;'>🃏</b></span>`;
                                } else {
                                    preview += ` <span style='display:inline-block;padding:2px 8px;border-radius:6px;background:#fff3d1;border:1px solid #e2b200;font-size:1.1em;vertical-align:middle;'><b style='color:#222;font-size:1.2em;'>${c.toString()}</b></span>`;
                                }
                            });
                            const suits = [...new Set(nonJokers.map(c => c.suit).filter(Boolean))];
                            let effectsList = [];
                            suits.forEach(s => {
                                let blocked = currentEnemy && currentEnemy.suit && currentEnemy.suit === s && !jokerSelected;
                                switch (s) {
                                    case 'hearts': effectsList.push(blocked ? '<s>Recupera cartas</s>' : 'Recupera cartas'); break;
                                    case 'diamonds': effectsList.push(blocked ? '<s>Roba cartas</s>' : 'Roba cartas'); break;
                                    case 'clubs': effectsList.push(blocked ? '<s>Doble daño</s>' : 'Doble daño'); break;
                                    case 'spades': effectsList.push(blocked ? '<s>Reduce ataque</s>' : 'Reduce ataque'); break;
                                    default: break;
                                }
                            });
                            preview += ` <span style='margin-left:8px;vertical-align:middle;color:#444;'>Valor combinado: ${totalValue} · ${effectsList.join(' · ')}</span>`;
                            showMessage(preview);
                        } else {
                            showMessage('Combo inválido: las cartas deben compartir valor y suma ≤ 10, o ser A + otra carta');
                        }
                    } else {
                        // Comportamiento previo para 1 carta o carta+comodín
                        let mainCard = selectedCards.find(c => !c.isJoker) || selectedCards[0];
                        if (mainCard && !mainCard.isJoker && jokerSelected) {
                            preview = `<span style='display:inline-block;padding:2px 8px;border-radius:6px;background:#fff3d1;border:1px solid #e2b200;font-size:1.1em;vertical-align:middle;'><b style='color:#222;font-size:1.2em;'>${mainCard.toString()}</b></span>`;
                            preview += ` <span style='display:inline-block;padding:2px 8px;border-radius:6px;background:#f3e6ff;border:1px solid #a0a;font-size:1.1em;vertical-align:middle;'><b style='color:#a0a;font-size:1.2em;'>🃏</b></span>`;
                        } else if (mainCard && !mainCard.isJoker) {
                            preview = `<span style='display:inline-block;padding:2px 8px;border-radius:6px;background:#fff3d1;border:1px solid #e2b200;font-size:1.1em;vertical-align:middle;'><b style='color:#222;font-size:1.2em;'>${mainCard.toString()}</b></span>`;
                        } else if (mainCard && mainCard.isJoker) {
                            preview = `<span style='display:inline-block;padding:2px 8px;border-radius:6px;background:#f3e6ff;border:1px solid #a0a;font-size:1.1em;vertical-align:middle;'><b style='color:#a0a;font-size:1.2em;'>🃏 Descarta tu mano y vuelve a Robar</b></span>`;
                            showMessage(preview);
                        } else {
                            showMessage('Selecciona una carta para jugar');
                            return;
                        }

                        let effect = '';
                        let immunityWarn = '';
                        let hasImmunity = (currentEnemy && mainCard.suit && mainCard.suit === currentEnemy.suit && !mainCard.isJoker);
                        if (hasImmunity) {
                            if (jokerSelected) {
                                immunityWarn = " <span style='color:#c00;font-weight:bold;background:#ffeaea;padding:2px 6px;border-radius:4px;margin-left:8px;'><s>INMUNIDAD</s></span>";
                            } else {
                                immunityWarn = " <span style='color:#c00;font-weight:bold;background:#ffeaea;padding:2px 6px;border-radius:4px;margin-left:8px;'>INMUNIDAD</span>";
                            }
                        }
                        switch(mainCard.suit) {
                            case 'hearts': effect = '<span style="color:#080;font-weight:bold;">Recupera cartas del descarte 🪄</span>'; break;
                            case 'diamonds': effect = '<span style="color:#bfad4e;font-weight:bold;">Roba cartas 🎴</span>'; break;
                            case 'clubs': effect = '<span style="color:#c00;font-weight:bold;">Doble daño ⚔️</span>'; break;
                            case 'spades': effect = '<span style="color:#06c;font-weight:bold;">Reduce ataque enemigo ⚔️</span>'; break;
                            default: effect = '';
                        }
                        if (effect) {
                            if (hasImmunity && !mainCard.isJoker && !jokerSelected) {
                                effect = `<s>${effect}</s>`;
                            }
                            preview += ` <span style='margin-left:8px;vertical-align:middle;'>${effect}</span>`;
                        }
                        preview += immunityWarn;
                        showMessage(preview);
                    }
                } else {
                    // Mostrar progreso de descarte durante ataque enemigo
                        const totalValue = selectedCards.reduce((sum, c) => sum + getPlayValue(c), 0);
                        showMessage(`Descartando: ${totalValue}/${requiredDiscard}`);
                }
            }
            updatePlayButton();
        });
    }
    
    container.appendChild(cardElement);
}

// Renderizar pila de mazo (dorso de carta)
function renderDeckPile(container, count) {
    container.innerHTML = '';
    if (count > 0) {
        const deckElement = document.createElement('div');
        deckElement.className = 'deck-pile';
        container.appendChild(deckElement);
    }
}

// Actualizar la interfaz
function updateUI() {
    // Actualizar contadores
    document.getElementById('castle-count').textContent = castleDeck.length;
    document.getElementById('tavern-count').textContent = tavernDeck.length;
    document.getElementById('discard-count').textContent = discardPile.length;
    
    // Renderizar mazo de castillo
    renderDeckPile(document.getElementById('castle-deck'), castleDeck.length);
    
    // Renderizar mazo de descartes: mostrar siempre el dorso, sin cartas boca arriba
    const discardPileElement = document.getElementById('discard-pile');
    discardPileElement.innerHTML = '';
    // Usar renderDeckPile para mostrar el dorso del mazo; si hay cartas, hacerlo clickable
    renderDeckPile(discardPileElement, discardPile.length);
    discardPileElement.style.cursor = discardPile.length > 0 ? 'pointer' : 'default';
    
    // Renderizar mazo de castillo
    renderDeckPile(document.getElementById('castle-deck'), castleDeck.length);
    
    // Renderizar enemigo actual
    const currentEnemyContainer = document.getElementById('current-enemy');
    currentEnemyContainer.innerHTML = '';
    if (currentEnemy) {
        renderCard(currentEnemy, currentEnemyContainer, false, true); // Mostrar stats
    } else {
        // Si no hay enemigo y quedan cartas en el mazo de castillo, sacar uno
        if (castleDeck.length > 0) {
            currentEnemy = drawEnemy();
            if (currentEnemy) {
                showMessage(`Nuevo enemigo: ${currentEnemy.toString()}`);
                renderCard(currentEnemy, currentEnemyContainer, false, true);
            }
        } else if (castleDeck.length === 0 && !currentEnemy) {
            // No quedan enemigos por sacar: el jugador gana la partida
            const jokersLeft = jokers ? jokers.length : 0;
            let victoryType = 'Victoria de Bronce';
            if (jokersLeft === 2) victoryType = 'Victoria de Oro';
            else if (jokersLeft === 1) victoryType = 'Victoria de Plata';
            celebrateVictory();
            showVictoryModal(victoryType, jokersLeft);
        }
    }
    
    // Renderizar comodines: siempre mostrar dos ranuras para mantener el área constante
    const jokersContainer = document.getElementById('jokers');
    jokersContainer.innerHTML = '';
    const MAX_JOKER_SLOTS = 2;
    for (let i = 0; i < MAX_JOKER_SLOTS; i++) {
        if (jokers[i]) {
            renderCard(jokers[i], jokersContainer, true);
        } else {
            // placeholder para mantener tamaño y layout constantes aunque se jueguen comodines
            const placeholder = document.createElement('div');
            // Usar clase 'placeholder' en lugar de 'joker' para evitar estilos/texteos de comodín
            placeholder.className = 'card placeholder empty';

            const bigValue = document.createElement('div');
            bigValue.className = 'card-big-value';
            bigValue.textContent = '';

            const bigSuit = document.createElement('div');
            bigSuit.className = 'card-big-suit';
            bigSuit.textContent = '';

            placeholder.appendChild(bigValue);
            placeholder.appendChild(bigSuit);
            jokersContainer.appendChild(placeholder);
        }
    }
    // Habilitar/deshabilitar botón de jugar comodín
    const playJokerBtn = document.getElementById('play-joker-btn');
    if (playJokerBtn) {
        playJokerBtn.disabled = !(jokers && jokers.length > 0);
    }
    
    // Renderizar mano del jugador
    const playerHandContainer = document.getElementById('player-hand');
    playerHandContainer.innerHTML = '';
    playerHand.forEach(card => renderCard(card, playerHandContainer, true));
    
    // Actualizar botón de jugar
    updatePlayButton();
    
    // Renderizar mazo de taberna
    renderDeckPile(document.getElementById('tavern-deck'), tavernDeck.length);
    
    // Actualizar display de defensa
    const defenseDisplay = document.getElementById('defense-display');
    const defenseValue = document.getElementById('defense-value');
    if (playerDefense > 0) {
        defenseDisplay.style.display = 'inline-block';
        defenseValue.textContent = playerDefense;
    } else {
        defenseDisplay.style.display = 'none';
    }
}

// Iniciar juego
function startGame() {
    console.log('Iniciando Regicide...');
    
    // Crear y separar las barajas
    const decks = createDecks();
    castleDeck = decks.castle;
    tavernDeck = decks.tavern;
    jokers = decks.jokers;
    
    // Reiniciar estado
    playerHand = [];
    currentEnemy = null;
    discardPile = [];
    selectedCards = [];
    requiredDiscard = 0;
    playerDefense = 0;
    
    console.log(`Mazo de castillo: ${castleDeck.length} cartas (J, Q, K)`);
    console.log(`Mazo de taberna: ${tavernDeck.length} cartas`);
    console.log(`Comodines: ${jokers.length}`);
    
    // Sacar la primera carta del mazo de castillo antes de dar el turno al jugador
    currentEnemy = drawEnemy();
    if (currentEnemy) {
        console.log(`Enemigo actual: ${currentEnemy.toString()}`);
        try { showSpawnEffect(currentEnemy); } catch (e) {}
    }
    else console.log('No hay enemigos en el mazo de castillo');

    // Establecer estado a turno del jugador solo después de asegurar enemigo/victoria
    gameState = 'playerTurn';
    
    // Repartir cartas iniciales al jugador
    playerHand = drawFromTavern(MAX_HAND_SIZE);
    console.log(`Mano inicial: ${playerHand.length} cartas`);
    
    showMessage('Juega una carta');
    updateUI();
}

// Event listeners
document.getElementById('play-card').addEventListener('click', playCard);
document.getElementById('retry-game').addEventListener('click', retryGame);
document.getElementById('close-discard').addEventListener('click', closeDiscardModal);
// Close button for defeat modal
const closeGameOverBtn = document.getElementById('close-gameover');
if (closeGameOverBtn) closeGameOverBtn.addEventListener('click', () => {
    const gom = document.getElementById('game-over-modal');
    if (gom) {
        gom.classList.remove('show');
        gom.style.display = 'none';
    }
});

// Event listener para el mazo de descartes
document.getElementById('discard-pile').addEventListener('click', showDiscardModal);

// Botón para jugar comodín (debajo del área de comodines)
const playJokerBtnEl = document.getElementById('play-joker-btn');
if (playJokerBtnEl) playJokerBtnEl.addEventListener('click', playJokerButton);

// Info modal: abrir/cerrar
const infoBtn = document.getElementById('info-btn');
if (infoBtn) infoBtn.addEventListener('click', () => {
    const m = document.getElementById('info-modal');
    if (m) m.classList.add('show');
});

const closeInfoBtn = document.getElementById('close-info');
if (closeInfoBtn) closeInfoBtn.addEventListener('click', () => {
    const m = document.getElementById('info-modal');
    if (m) m.classList.remove('show');
});

// Top-right close button for info modal (if present)
const closeInfoTopBtn = document.getElementById('close-info-top');
if (closeInfoTopBtn) closeInfoTopBtn.addEventListener('click', () => {
    const m = document.getElementById('info-modal');
    if (m) m.classList.remove('show');
});

// Theme and volume buttons (copied behavior from Queens)
const themeBtn = document.getElementById('theme-btn');
const volumeBtn = document.getElementById('volume-btn');
if (themeBtn) themeBtn.addEventListener('click', () => {
    const currentTheme = document.body.getAttribute('data-theme') || 'light';
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.body.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    // update icon
    const ic = themeBtn.querySelector('.icon');
    if (ic) ic.textContent = newTheme === 'dark' ? '🌙' : '🌞';
});
if (volumeBtn) volumeBtn.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    volumeBtn.classList.toggle('muted', !soundEnabled);
    const icon = volumeBtn.querySelector('.icon');
    if (icon) icon.textContent = soundEnabled ? '🔊' : '🔇';
});

// Load saved theme on start and set initial icons
const savedTheme = localStorage.getItem('theme') || 'light';
document.body.setAttribute('data-theme', savedTheme);
if (themeBtn) {
    const ic = themeBtn.querySelector('.icon');
    if (ic) ic.textContent = savedTheme === 'dark' ? '🌙' : '🌞';
}
if (volumeBtn) {
    const ic = volumeBtn.querySelector('.icon');
    if (ic) ic.textContent = soundEnabled ? '🔊' : '🔇';
    volumeBtn.classList.toggle('muted', !soundEnabled);
}

// Iniciar el juego automáticamente al cargar la página
console.log('Regicide cargado. Iniciando partida...');
startGame();
