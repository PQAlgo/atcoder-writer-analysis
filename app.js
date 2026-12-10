.sort-button {
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    font-weight: bold;
    cursor: pointer;
    padding: 4px;
}

.sort-button:hover {
    opacity: 0.65;
}

.sort-button::after {
    content: " ↕";
    opacity: 0.4;
}

.sort-button.active::after {
    content: " ↓";
    opacity: 1;
}

.sort-button.active.ascending::after {
    content: " ↑";
}
