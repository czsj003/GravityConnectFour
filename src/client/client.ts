import * as THREE from 'three';
import { GUI } from 'dat.gui';
import * as TWEEN from '@tweenjs/tween.js';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
let raycaster = new THREE.Raycaster();
let mouse = new THREE.Vector2();

// Game Configuration
const GRID_SIZE = 5;
const CELL_SIZE = 1.6;
const GAP = 0.4;
const CELL_HEIGHT = 1.6;
const GAP_Z = 0.4;
const BOARD_SPAN = (CELL_SIZE + GAP) * GRID_SIZE - GAP;

// Game Condition
type GameMode = 'PVP' | 'AI';
type AIDifficulty = 'Easy' | 'Medium' | 'Hard';
type PlayerOrder = 'first' | 'second';

let currentPlayer: 'X' | 'O' = 'X';
let board: (null | 'X' | 'O')[][][] = Array(GRID_SIZE).fill(null).map(() =>
    Array(GRID_SIZE).fill(null).map(() =>
        Array(GRID_SIZE).fill(null)
    ));
let currentZ: number[][] = Array(GRID_SIZE).fill(0).map(() =>
    Array(GRID_SIZE).fill(0)
);
let gameActive = true;
let gameMode: GameMode = 'PVP';
let aiDifficulty: AIDifficulty = 'Medium';
let playerOrder: PlayerOrder = 'first';
let isGameStarted = false;

//Timner
let countdown = 15;
let countdownInterval: NodeJS.Timeout | null = null;
let countdownElement: HTMLDivElement;

function init() {
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    document.body.appendChild(renderer.domElement);

    initBoard();
    initLights();

    camera.position.set(BOARD_SPAN * 0.8, BOARD_SPAN * 1.2, BOARD_SPAN * 0.8);
    camera.lookAt(0, 0, 0);

    renderer.domElement.addEventListener('mousedown', onMouseDown);
    renderer.domElement.addEventListener('mousemove', onMouseMove);
    renderer.domElement.addEventListener('mouseup', onMouseUp);
    renderer.domElement.addEventListener('mouseleave', onMouseUp);
    renderer.domElement.addEventListener('wheel', onMouseWheel);

    //Timer
    countdownElement = document.createElement('div');
    countdownElement.style.position = 'absolute';
    countdownElement.style.top = '20px';
    countdownElement.style.left = '50%';
    countdownElement.style.transform = 'translateX(-50%)';
    countdownElement.style.fontSize = '24px';
    countdownElement.style.fontFamily = 'Arial';
    countdownElement.style.color = '#ffffff';
    countdownElement.style.backgroundColor = 'rgba(0, 0, 0, 0.5)';
    countdownElement.style.padding = '6px 16px';
    countdownElement.style.borderRadius = '8px';
    countdownElement.style.zIndex = '999';
    countdownElement.innerText = '';
    document.body.appendChild(countdownElement);
}

function initLights() {
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.2);
    directionalLight.position.set(BOARD_SPAN * 0.5, BOARD_SPAN * 1.5, BOARD_SPAN * 0.5);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    scene.add(directionalLight);
}

function initBoard() {
    const BOARD_HEIGHT = 0.1;
    const boardGeometry = new THREE.BoxGeometry(BOARD_SPAN, BOARD_HEIGHT, BOARD_SPAN);
    const boardMaterial = new THREE.MeshPhongMaterial({ color: 0x505050, shininess: 100 });
    const boardBase = new THREE.Mesh(boardGeometry, boardMaterial);
    boardBase.position.y = -BOARD_HEIGHT / 2;
    boardBase.receiveShadow = true;
    scene.add(boardBase);

    const cellGeometry = new THREE.PlaneGeometry(CELL_SIZE, CELL_SIZE);
    const cellMaterial = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
    const outlineMaterial = new THREE.LineBasicMaterial({ color: 0x888888, linewidth: 2 });

    for (let row = 0; row < GRID_SIZE; row++) {
        for (let col = 0; col < GRID_SIZE; col++) {
            const x = (col - (GRID_SIZE - 1)/2) * (CELL_SIZE + GAP);
            const z = (row - (GRID_SIZE - 1)/2) * (CELL_SIZE + GAP);
            
            const cell = new THREE.Mesh(cellGeometry, cellMaterial);
            cell.rotation.x = -Math.PI/2;
            cell.position.set(x, BOARD_HEIGHT/2 + 0.01, z);
            cell.userData = { row, col };
            scene.add(cell);

            const outlineGeometry = new THREE.EdgesGeometry(new THREE.PlaneGeometry(CELL_SIZE, CELL_SIZE));
            const outline = new THREE.LineSegments(outlineGeometry, outlineMaterial);
            outline.position.copy(cell.position);
            outline.rotation.x = -Math.PI/2;
            outline.renderOrder = 1;
            scene.add(outline);
        }
    }
}

// Input Control
let isDragging = false;
let previousMousePosition = { x: 0, y: 0 };

function onMouseDown(event: MouseEvent) {
    isDragging = true;
    previousMousePosition = { x: event.clientX, y: event.clientY };
}

function onMouseMove(event: MouseEvent) {
    if (!isDragging) return;
    const deltaX = (event.clientX - previousMousePosition.x) * 0.02;
    const deltaY = (event.clientY - previousMousePosition.y) * 0.02;
    const direction = new THREE.Vector3(-deltaX, deltaY, 0);
    direction.applyQuaternion(camera.quaternion);
    camera.position.add(direction);
    camera.lookAt(0, 0, 0);
    previousMousePosition = { x: event.clientX, y: event.clientY };
}

function onMouseUp(event: MouseEvent) {
    if (!isDragging) return;
    isDragging = false;

    const dx = event.clientX - previousMousePosition.x;
    const dy = event.clientY - previousMousePosition.y;
    const distance = Math.sqrt(dx*dx + dy*dy);

    if (distance < 10) handleBoardClick(event);
}

function onMouseWheel(event: WheelEvent) {
    event.preventDefault();
    const ZOOM_SPEED = 2;
    const MIN_DISTANCE = 10;
    const MAX_DISTANCE = 50;
    
    const cameraToOrigin = new THREE.Vector3().subVectors(camera.position, new THREE.Vector3(0, 0, 0));
    const currentDistance = cameraToOrigin.length();
    
    let newDistance = currentDistance + (event.deltaY > 0 ? ZOOM_SPEED : -ZOOM_SPEED);
    newDistance = Math.max(MIN_DISTANCE, Math.min(newDistance, MAX_DISTANCE));
    
    const direction = cameraToOrigin.normalize();
    camera.position.copy(direction.multiplyScalar(newDistance));
    camera.lookAt(0, 0, 0);
}

function isBoardFull(): boolean {
    for (let col = 0; col < GRID_SIZE; col++) {
        for (let row = 0; row < GRID_SIZE; row++) {
            if (currentZ[col][row] < GRID_SIZE) {
                return false;
            }
        }
    }
    return true;
}

// Game logic
function handleBoardClick(event: MouseEvent) {
    if (!isGameStarted || !gameActive || (gameMode === 'AI' && currentPlayer !== getHumanSide())) return;

    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(scene.children);

    for (const intersect of intersects) {
        const cell = intersect.object;
        if (cell instanceof THREE.Mesh && cell.material instanceof THREE.MeshBasicMaterial) {
            const col = cell.userData.col;
            const row = cell.userData.row;
            const layer = currentZ[col][row];

            if (layer >= GRID_SIZE) return;

            board[col][row][layer] = currentPlayer;
            placePiece(col, row, layer);
            
            if (checkWinner(col, row, layer)) {
                gameActive = false;
                stopCountdown();
                setTimeout(() => alert(`${currentPlayer} Win!`), 100);
                return;
            }

            if (isBoardFull()) {
                gameActive = false;
                stopCountdown();
                setTimeout(() => alert(`Draw! The board is full.`), 100);
                return;
            }

            currentZ[col][row]++;
            currentPlayer = currentPlayer === 'X' ? 'O' : 'X';

            if (gameActive) startCountdown();

            if (gameActive && gameMode === 'AI') {
                setTimeout(() => {
                    if (currentPlayer === getAISide()) makeAIMove();
                }, 500);
            }
            return;
        }
    }
}

function startCountdown() {
    stopCountdown();
    countdown = 15;
    updateCountdownUI();

    countdownInterval = setInterval(() => {
        countdown--;
        updateCountdownUI();
        if (countdown <= 0) {
            stopCountdown();
            gameActive = false;
            isGameStarted = false;
            const loser = currentPlayer;
            const winner = loser === 'X' ? 'O' : 'X';
            alert(`${loser} Lose By Timeout，${winner} Win！`);
        }
    }, 1000);
}

function stopCountdown() {
    if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
    }
}

function updateCountdownUI() {
    countdownElement.innerText = `Player ${currentPlayer} Remaining Time：${countdown}s`;
}

function placePiece(col: number, row: number, layer: number) {
    const x = (col - (GRID_SIZE-1)/2) * (CELL_SIZE + GAP);
    const z = (row - (GRID_SIZE-1)/2) * (CELL_SIZE + GAP);
    const y = layer * (CELL_HEIGHT + GAP_Z) + CELL_HEIGHT/2;

    const geometry = new THREE.BoxGeometry(CELL_SIZE*0.95, CELL_HEIGHT, CELL_SIZE*0.95);
    const material = new THREE.MeshStandardMaterial({
        color: currentPlayer === 'X' ? 0x53C4F5 : 0xF44336,
        metalness: 0.2,
        roughness: 0.1
    });

    const piece = new THREE.Mesh(geometry, material);
    piece.userData = { col, row, layer };
    piece.castShadow = true;
    piece.position.set(x, y, z);
    scene.add(piece);

    new TWEEN.Tween(piece.position)
        .to({ y: y }, 600)
        .easing(TWEEN.Easing.Quadratic.Out)
        .start();
}

function checkJumpThreat(col: number, row: number, layer: number, player: 'X' | 'O'): boolean {
    board[col][row][layer] = player;
    const directions = getAllDirections();

    for (const [dx, dy, dz] of directions) {
        const aCol = col - dx;
        const aRow = row - dy;
        const aLayer = layer - dz;

        const cCol = col + dx;
        const cRow = row + dy;
        const cLayer = layer + dz;

        if (
            inBounds(aCol, aRow, aLayer) && board[aCol][aRow][aLayer] === player &&
            inBounds(cCol, cRow, cLayer) && board[cCol][cRow][cLayer] === player
        ) {
            board[col][row][layer] = null;
            return true;
        }
    }

    board[col][row][layer] = null;
    return false;
}

function isSupported(col: number, row: number, layer: number): boolean {
    return layer === 0 || board[col][row][layer - 1] !== null;
}

function isNearEdge(col: number, row: number): boolean {
    return col === 0 || col === GRID_SIZE - 1 || row === 0 || row === GRID_SIZE - 1;
}

function isCorner(col: number, row: number): boolean {
    return (
        (col === 0 || col === GRID_SIZE - 1) &&
        (row === 0 || row === GRID_SIZE - 1)
    );
}

function makeAIMove() {
    if (!gameActive) return;

    // 1. Check Win
    for (let col = 0; col < GRID_SIZE; col++) {
        for (let row = 0; row < GRID_SIZE; row++) {
            for (let layer = 0; layer < GRID_SIZE; layer++) {
                if (!isSupported(col, row, layer) || board[col][row][layer] !== null) continue;

                if (checkPotentialWin(col, row, layer, getAISide(), 4)) {
                    return placeAIMove(col, row);
                }
            }
        }
    }

    // 2. Block User To Win
    for (let col = 0; col < GRID_SIZE; col++) {
        for (let row = 0; row < GRID_SIZE; row++) {
            for (let layer = 0; layer < GRID_SIZE; layer++) {
                if (!isSupported(col, row, layer) || board[col][row][layer] !== null) continue;

                if (checkPotentialWin(col, row, layer, getHumanSide(), 4)) {
                    return placeAIMove(col, row);
                }
            }
        }
    }

    // 3. Block Jump Threat: A _ A → block B
    for (let col = 0; col < GRID_SIZE; col++) {
        for (let row = 0; row < GRID_SIZE; row++) {
            for (let layer = 0; layer < GRID_SIZE; layer++) {
                if (!isSupported(col, row, layer) || board[col][row][layer] !== null) continue;

                if (!isCorner(col, row) && checkJumpThreat(col, row, layer, getHumanSide())) {
                    return placeAIMove(col, row);
                }
            }
        }
    }

    // 4. Try to use Jump Attack: A _ A → place B to build offensive
    for (let col = 0; col < GRID_SIZE; col++) {
        for (let row = 0; row < GRID_SIZE; row++) {
            for (let layer = 0; layer < GRID_SIZE; layer++) {
                if (!isSupported(col, row, layer) || board[col][row][layer] !== null) continue;

                if (!isCorner(col, row) && checkJumpThreat(col, row, layer, getHumanSide())) {
                    return placeAIMove(col, row);
                }
            }
        }
    }

    // 5. Prevent Potential threat (three in row)
    for (let col = 0; col < GRID_SIZE; col++) {
        for (let row = 0; row < GRID_SIZE; row++) {
            for (let layer = 0; layer < GRID_SIZE; layer++) {
                if (!isSupported(col, row, layer) || board[col][row][layer] !== null) continue;
    
                if (!isNearEdge(col, row) && checkPotentialWin(col, row, layer, getHumanSide(), 3)) {
                    return placeAIMove(col, row);
                }
            }
        }
    }

    // 6. Create Attack Chance
    let bestScore = -Infinity;
    let bestMoves: [number, number][] = [];
    
    for (let col = 0; col < GRID_SIZE; col++) {
        for (let row = 0; row < GRID_SIZE; row++) {
            for (let layer = 0; layer < GRID_SIZE; layer++) {
                if (!isSupported(col, row, layer) || board[col][row][layer] !== null) continue;

                const score = evaluatePosition(col, row, layer);
                if (score > bestScore) {
                    bestScore = score;
                    bestMoves = [[col, row]];
                } else if (score === bestScore) {
                    bestMoves.push([col, row]);
                }
            }
        }
    }

    if (bestMoves.length > 0) {
        const [col, row] = bestMoves[Math.floor(Math.random() * bestMoves.length)];
        placeAIMove(col, row);
    }
}

function checkPotentialWin(col: number, row: number, layer: number, player: 'X' | 'O', requiredLength: number): boolean {
    board[col][row][layer] = player;
    const win = checkLine(col, row, layer, player, requiredLength);
    board[col][row][layer] = null;
    return win;
}

function getAllDirections(): [number, number, number][] {
    const directions: [number, number, number][] = [];
    for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
            for (let dz = -1; dz <= 1; dz++) {
                if (dx === 0 && dy === 0 && dz === 0) continue;
                directions.push([dx, dy, dz]);
            }
        }
    }
    return directions;
}

function checkLine(col: number, row: number, layer: number, player: 'X' | 'O', requiredLength: number): boolean {
    const directions = getAllDirections();

    for (const [dx, dy, dz] of directions) {
        let count = 1;

        for (let i = 1; i < requiredLength; i++) {
            const x = col + dx*i;
            const y = row + dy*i;
            const z = layer + dz*i;
            if (!inBounds(x, y, z) || board[x][y][z] !== player) break;
            count++;
        }

        for (let i = 1; i < requiredLength; i++) {
            const x = col - dx*i;
            const y = row - dy*i;
            const z = layer - dz*i;
            if (!inBounds(x, y, z) || board[x][y][z] !== player) break;
            count++;
        }

        if (count >= requiredLength) return true;
    }
    return false;
}

function evaluatePosition(col: number, row: number, layer: number): number {
    let score = 0;
    const center = (GRID_SIZE - 1)/2;
    
    // Basic position points
    score += 15 - (Math.abs(col - center) + Math.abs(row - center)) * 3;
    
    // Attack potential
    score += evaluateThreat(col, row, layer, getAISide()) * 1.2;
    
    // Defense potential
    score += evaluateThreat(col, row, layer, getHumanSide()) * 1.0;
    
    return score + Math.random() * 2;
}

function evaluateThreat(col: number, row: number, layer: number, player: 'X' | 'O'): number {
    let threatScore = 0;
    board[col][row][layer] = player;

    const directions = getAllDirections();

    for (const [dx, dy, dz] of directions) {
        let consecutive = 1;
        let openEnds = 0;

        // Positive detection
        let blocked = false;
        for (let i = 1; i < 4; i++) {
            const x = col + dx*i;
            const y = row + dy*i;
            const z = layer + dz*i;
            if (!inBounds(x, y, z)) {
                blocked = true;
                break;
            }
            if (board[x][y][z] === player) {
                consecutive++;
            } else {
                if (board[x][y][z] === null) openEnds++;
                else blocked = true;
                break;
            }
        }

        // Negative detection
        if (!blocked) {
            for (let i = 1; i < 4; i++) {
                const x = col - dx*i;
                const y = row - dy*i;
                const z = layer - dz*i;
                if (!inBounds(x, y, z)) break;
                if (board[x][y][z] === player) {
                    consecutive++;
                } else {
                    if (board[x][y][z] === null) openEnds++;
                    break;
                }
            }
        }

        // Score rules
        if (consecutive >= 4) {
            threatScore += 1000;
        } else if (consecutive === 3) {
            threatScore += openEnds * 100;
        } else if (consecutive === 2) {
            threatScore += openEnds * 10;
        }
    }

    board[col][row][layer] = null;
    return threatScore;
}

function placeAIMove(col: number, row: number) {
    const layer = currentZ[col][row];
    board[col][row][layer] = currentPlayer;
    placePiece(col, row, layer);
    
    if (checkWinner(col, row, layer)) {
        gameActive = false;
        stopCountdown();
        setTimeout(() => alert(`${currentPlayer} Win!`), 100);
        return;
    }

    if (isBoardFull()) {
        gameActive = false;
        stopCountdown();
        setTimeout(() => alert(`Draw! The board is full.`), 100);
        return;
    }

    currentZ[col][row]++;
    currentPlayer = currentPlayer === 'X' ? 'O' : 'X';

    if (gameActive) startCountdown();
}

// checkWinner
function checkWinner(col: number, row: number, layer: number): boolean {
    const player = currentPlayer;
    const directions = getAllDirections();
    for (const [dx, dy, dz] of directions) {
        let count = 1;

        for (let i = 1; i < 4; i++) {
            const x = col + dx*i;
            const y = row + dy*i;
            const z = layer + dz*i;
            if (!inBounds(x, y, z) || board[x][y][z] !== player) break;
            count++;
        }

        for (let i = 1; i < 4; i++) {
            const x = col - dx*i;
            const y = row - dy*i;
            const z = layer - dz*i;
            if (!inBounds(x, y, z) || board[x][y][z] !== player) break;
            count++;
        }

        if (count >= 4) {
            highlightWinner(col, row, layer, dx, dy, dz);
            return true;
        }
    }
    return false;
}

function inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && x < GRID_SIZE && 
           y >= 0 && y < GRID_SIZE &&
           z >= 0 && z < GRID_SIZE;
}

function highlightWinner(col: number, row: number, layer: number, dx: number, dy: number, dz: number) {
    const HIGHLIGHT_COLORS = { 'X': 0x0019FF, 'O': 0xB41900 };

    for (let i = -3; i <= 3; i++) {
        const x = col + dx*i;
        const y = row + dy*i;
        const z = layer + dz*i;
        
        scene.children.forEach(child => {
            if (child instanceof THREE.Mesh && 
                child.userData?.col === x &&
                child.userData?.row === y &&
                child.userData?.layer === z
            ) {
                (child.material as THREE.MeshStandardMaterial).color.setHex(HIGHLIGHT_COLORS[currentPlayer]);
                child.material.needsUpdate = true;
            }
        });
    }
}

// System Features
function initializeGame() {
    board = Array(GRID_SIZE).fill(null).map(() =>
        Array(GRID_SIZE).fill(null).map(() =>
            Array(GRID_SIZE).fill(null)
        )
    );
    currentZ = Array(GRID_SIZE).fill(0).map(() => Array(GRID_SIZE).fill(0));

    scene.children.slice().forEach(child => {
        if (child instanceof THREE.Mesh &&
            child.material instanceof THREE.MeshStandardMaterial) {
            scene.remove(child);
        }
    });

    gameActive = true;
    isGameStarted = false;
    currentPlayer = 'X';

    stopCountdown();
    countdownElement.innerText = '';
}

function startGame() {
    initializeGame();

    if (gameMode === 'AI') {
        currentPlayer = playerOrder === 'first' ? getHumanSide() : getAISide();
    }

    isGameStarted = true;

    if (gameMode === 'AI' && currentPlayer === getAISide()) {
        setTimeout(() => makeAIMove(), 500);
    } else {
        startCountdown();
    }
}


// GUI Control
const gui = new GUI();
const controls = {
    GameMode: gameMode,
    AIDifficulty: aiDifficulty,
    PlayerOrder: playerOrder,
    StartGame: () => startGame(),
    CurrentPlayer: 'X'
};

const modeFolder = gui.addFolder('Game Settings');
modeFolder.add(controls, 'GameMode', ['PVP', 'AI']).onChange((value: GameMode) => {
    gameMode = value;
});
modeFolder.add(controls, 'AIDifficulty', ['Easy', 'Medium', 'Hard']).onChange((value: AIDifficulty) => {
    aiDifficulty = value;
});
modeFolder.add(controls, 'PlayerOrder', ['first', 'second']).onChange((value: PlayerOrder) => {
    playerOrder = value;
});
modeFolder.open();

gui.add(controls, 'StartGame').name("Start Game");
gui.add(controls, 'CurrentPlayer').listen().name("Current Player");

// Helper Functions
function getHumanSide(): 'X' | 'O' {
    return playerOrder === 'first' ? 'X' : 'O';
}

function getAISide(): 'X' | 'O' {
    return playerOrder === 'first' ? 'O' : 'X';
}

// Window Adaptation
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// Start
function animate() {
    requestAnimationFrame(animate);
    TWEEN.update();
    controls.CurrentPlayer = currentPlayer;
    renderer.render(scene, camera);
}

init();
animate();
initializeGame();
