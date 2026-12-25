// Unified 19-theme dynamic PDF & stroke annotation engine matching Zournal++ (T1) & T2 subtle surround

export const STUDIO_THEMES = [
    // Fixed Slot 0 + Core themes (subtle T2-matching dark-tinted surround)
    {
        id: 'original-white', name: 'Original White', category: 'Core', enabled: false, isDark: false,
        bg: '#FFFFFF', fg: '#000000', surround: '#2A2A2E', border: '#FF0000', selection: '#6495ED',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Green', hex: '#008000' },
            { name: 'Light Blue', hex: '#00C0FF' }, { name: 'Light Green', hex: '#00FF00' },
            { name: 'Blue', hex: '#3333CC' }, { name: 'Gray', hex: '#808080' },
            { name: 'Red', hex: '#FF0000' }, { name: 'Magenta', hex: '#FF00FF' },
            { name: 'Orange', hex: '#FF8000' }, { name: 'Yellow', hex: '#FFFF00' },
            { name: 'White', hex: '#FFFFFF' },
        ],
    },
    {
        id: 'catppuccin-latte', name: 'Catppuccin Latte', category: 'Catppuccin', enabled: true, isDark: false,
        bg: '#EFF1F5', fg: '#4C4F69', surround: '#2A2C36', border: '#7287FD', selection: '#1E66F5',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Green', hex: '#40A02B' },
            { name: 'Sky', hex: '#04A5E5' }, { name: 'Teal', hex: '#179299' },
            { name: 'Blue', hex: '#1E66F5' }, { name: 'Lavender', hex: '#7287FD' },
            { name: 'Red', hex: '#D20F39' }, { name: 'Mauve', hex: '#8839EF' },
            { name: 'Peach', hex: '#FE640B' }, { name: 'Yellow', hex: '#DF8E1D' },
            { name: 'Pink', hex: '#EA76CB' },
        ],
    },
    {
        id: 'nord-light', name: 'Nord Light', category: 'Core', enabled: true, isDark: false,
        bg: '#ECEFF4', fg: '#3B4252', surround: '#2E3440', border: '#5E81AC', selection: '#81A1C1',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Frost Teal', hex: '#8FBCBB' },
            { name: 'Frost Cyan', hex: '#88C0D0' }, { name: 'Frost Blue', hex: '#81A1C1' },
            { name: 'Deep Blue', hex: '#5E81AC' }, { name: 'Polar Gray', hex: '#4C566A' },
            { name: 'Aurora Red', hex: '#BF616A' }, { name: 'Aurora Purple', hex: '#B48EAD' },
            { name: 'Aurora Orange', hex: '#D08770' }, { name: 'Aurora Yellow', hex: '#EBCB8B' },
            { name: 'Aurora Green', hex: '#A3BE8C' },
        ],
    },
    {
        id: 'firefox-sepia', name: 'Sepia', category: 'Core', enabled: true, isDark: false,
        bg: '#F4ECD8', fg: '#5B4636', surround: '#2B2620', border: '#A1683A', selection: '#C48F5A',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Forest Green', hex: '#2E7D32' },
            { name: 'Ocean Blue', hex: '#0277BD' }, { name: 'Deep Teal', hex: '#00838F' },
            { name: 'Indigo', hex: '#283593' }, { name: 'Warm Brown', hex: '#795548' },
            { name: 'Crimson', hex: '#B71C1C' }, { name: 'Plum', hex: '#7B1FA2' },
            { name: 'Burnt Orange', hex: '#D84315' }, { name: 'Ochre', hex: '#F9A825' },
            { name: 'Slate', hex: '#9E9E9E' },
        ],
    },
    {
        id: 'nord-dark', name: 'Nord Dark', category: 'Core', enabled: true, isDark: true,
        bg: '#2E3440', fg: '#D8DEE9', surround: '#242933', border: '#88C0D0', selection: '#5E81AC',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Aurora Green', hex: '#A3BE8C' },
            { name: 'Frost Cyan', hex: '#88C0D0' }, { name: 'Frost Teal', hex: '#8FBCBB' },
            { name: 'Frost Blue', hex: '#81A1C1' }, { name: 'Deep Blue', hex: '#5E81AC' },
            { name: 'Aurora Red', hex: '#BF616A' }, { name: 'Aurora Purple', hex: '#B48EAD' },
            { name: 'Aurora Orange', hex: '#D08770' }, { name: 'Aurora Yellow', hex: '#EBCB8B' },
            { name: 'Snow Storm', hex: '#ECEFF4' },
        ],
    },
    {
        id: 'dracula', name: 'Dracula', category: 'Dracula', enabled: true, isDark: true,
        bg: '#282A36', fg: '#F8F8F2', surround: '#21222C', border: '#BD93F9', selection: '#44475A',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Cyan', hex: '#8BE9FD' },
            { name: 'Green', hex: '#50FA7B' }, { name: 'Purple', hex: '#BD93F9' },
            { name: 'Pink', hex: '#FF79C6' }, { name: 'Red', hex: '#FF5555' },
            { name: 'Orange', hex: '#FFB86C' }, { name: 'Yellow', hex: '#F1FA8C' },
            { name: 'Comment', hex: '#6272A4' }, { name: 'Selection', hex: '#44475A' },
            { name: 'Foreground', hex: '#F8F8F2' },
        ],
    },
    {
        id: 'catppuccin-frappe', name: 'Catppuccin Frappé', category: 'Catppuccin', enabled: true, isDark: true,
        bg: '#303446', fg: '#C6D0F5', surround: '#232634', border: '#BABBF1', selection: '#8CAAEE',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Green', hex: '#A6D189' },
            { name: 'Sky', hex: '#99D1DB' }, { name: 'Teal', hex: '#81C8BE' },
            { name: 'Blue', hex: '#8CAAEE' }, { name: 'Lavender', hex: '#BABBF1' },
            { name: 'Red', hex: '#E78284' }, { name: 'Mauve', hex: '#CA9EE6' },
            { name: 'Peach', hex: '#EF9F76' }, { name: 'Yellow', hex: '#E5C890' },
            { name: 'Pink', hex: '#F4B8E4' },
        ],
    },
    {
        id: 'catppuccin-macchiato', name: 'Catppuccin Macchiato', category: 'Catppuccin', enabled: true, isDark: true,
        bg: '#24273A', fg: '#CAD3F5', surround: '#1E2030', border: '#B7BDF8', selection: '#8AADF4',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Green', hex: '#A6DA95' },
            { name: 'Sky', hex: '#91D7E3' }, { name: 'Teal', hex: '#8BD5CA' },
            { name: 'Blue', hex: '#8AADF4' }, { name: 'Lavender', hex: '#B7BDF8' },
            { name: 'Red', hex: '#ED8796' }, { name: 'Mauve', hex: '#C6A0F6' },
            { name: 'Peach', hex: '#F5A97F' }, { name: 'Yellow', hex: '#EED49F' },
            { name: 'Pink', hex: '#F5BDE6' },
        ],
    },
    {
        id: 'catppuccin-mocha', name: 'Catppuccin Mocha', category: 'Catppuccin', enabled: true, isDark: true,
        bg: '#1E1E2E', fg: '#CDD6F4', surround: '#181825', border: '#B4BEFE', selection: '#89B4FA',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Green', hex: '#A6E3A1' },
            { name: 'Sky', hex: '#89DCEB' }, { name: 'Teal', hex: '#94E2D5' },
            { name: 'Blue', hex: '#89B4FA' }, { name: 'Lavender', hex: '#B4BEFE' },
            { name: 'Red', hex: '#F38BA8' }, { name: 'Mauve', hex: '#CBA6F7' },
            { name: 'Peach', hex: '#FAB387' }, { name: 'Yellow', hex: '#F9E2AF' },
            { name: 'Pink', hex: '#F5C2E7' },
        ],
    },
    {
        id: 'obsidian-dark', name: 'Darker (Obsidian)', category: 'Core', enabled: true, isDark: true,
        bg: '#181A1F', fg: '#D0D5DF', surround: '#111317', border: '#58A6FF', selection: '#388BFD',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Emerald', hex: '#56D364' },
            { name: 'Electric Blue', hex: '#58A6FF' }, { name: 'Cyan', hex: '#39C5CF' },
            { name: 'Violet', hex: '#A371F7' }, { name: 'Muted Slate', hex: '#8B949E' },
            { name: 'Coral Red', hex: '#F85149' }, { name: 'Rose Pink', hex: '#F778BA' },
            { name: 'Amber Orange', hex: '#F0883E' }, { name: 'Gold Yellow', hex: '#E3B341' },
            { name: 'Soft White', hex: '#D0D5DF' },
        ],
    },
    {
        id: 'bw-inverted', name: 'Pure B&W Inverted', category: 'Core', enabled: true, isDark: true,
        bg: '#000000', fg: '#FFFFFF', surround: '#0A0A0A', border: '#FFFFFF', selection: '#448AFF',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Bright Green', hex: '#00E676' },
            { name: 'Bright Cyan', hex: '#40C4FF' }, { name: 'Bright Purple', hex: '#B388FF' },
            { name: 'Bright Blue', hex: '#448AFF' }, { name: 'Light Gray', hex: '#BDBDBD' },
            { name: 'Bright Red', hex: '#FF5252' }, { name: 'Bright Pink', hex: '#FF80AB' },
            { name: 'Bright Orange', hex: '#FFAB40' }, { name: 'Bright Yellow', hex: '#FFFF00' },
            { name: 'Pure White', hex: '#FFFFFF' },
        ],
    },

    // Community Themes
    {
        id: 'gruvbox-dark', name: 'Gruvbox Dark', category: 'Community', enabled: true, isDark: true,
        bg: '#282828', fg: '#EBDBB2', surround: '#1D2021', border: '#FABD2F', selection: '#83A598',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Green', hex: '#B8BB26' },
            { name: 'Blue', hex: '#83A598' }, { name: 'Aqua', hex: '#8EC07C' },
            { name: 'Purple', hex: '#D3869B' }, { name: 'Gray', hex: '#928374' },
            { name: 'Red', hex: '#FB4934' }, { name: 'Orange', hex: '#FE8019' },
            { name: 'Yellow', hex: '#FABD2F' }, { name: 'Stone', hex: '#A89984' },
            { name: 'Cream', hex: '#EBDBB2' },
        ],
    },
    {
        id: 'gruvbox-light', name: 'Gruvbox Light', category: 'Community', enabled: true, isDark: false,
        bg: '#FBF1C7', fg: '#3C3836', surround: '#2B2822', border: '#D79921', selection: '#458588',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Green', hex: '#79740E' },
            { name: 'Blue', hex: '#076678' }, { name: 'Aqua', hex: '#427B58' },
            { name: 'Purple', hex: '#8F3F71' }, { name: 'Gray', hex: '#7C6F64' },
            { name: 'Red', hex: '#9D0006' }, { name: 'Orange', hex: '#AF3A03' },
            { name: 'Yellow', hex: '#B57614' }, { name: 'Stone', hex: '#A89984' },
            { name: 'Charcoal', hex: '#3C3836' },
        ],
    },
    {
        id: 'tokyo-night', name: 'Tokyo Night', category: 'Community', enabled: true, isDark: true,
        bg: '#1A1B26', fg: '#C0CAF5', surround: '#16161E', border: '#7AA2F7', selection: '#3D59A1',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Green', hex: '#9ECE6A' },
            { name: 'Cyan', hex: '#7DCFFF' }, { name: 'Teal', hex: '#73DACA' },
            { name: 'Blue', hex: '#7AA2F7' }, { name: 'Purple', hex: '#BB9AF7' },
            { name: 'Red', hex: '#F7768E' }, { name: 'Orange', hex: '#FF9E64' },
            { name: 'Yellow', hex: '#E0AF68' }, { name: 'Comment', hex: '#565F89' },
            { name: 'Foreground', hex: '#C0CAF5' },
        ],
    },
    {
        id: 'solarized-light', name: 'Solarized Light', category: 'Community', enabled: true, isDark: false,
        bg: '#FDF6E3', fg: '#657B83', surround: '#252A2C', border: '#268BD2', selection: '#2AA198',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Green', hex: '#859900' },
            { name: 'Cyan', hex: '#2AA198' }, { name: 'Blue', hex: '#268BD2' },
            { name: 'Violet', hex: '#6C71C4' }, { name: 'Base0', hex: '#839496' },
            { name: 'Red', hex: '#DC322F' }, { name: 'Magenta', hex: '#D33682' },
            { name: 'Orange', hex: '#CB4B16' }, { name: 'Yellow', hex: '#B58900' },
            { name: 'Base01', hex: '#586E75' },
        ],
    },
    {
        id: 'solarized-dark', name: 'Solarized Dark', category: 'Community', enabled: true, isDark: true,
        bg: '#002B36', fg: '#839496', surround: '#122026', border: '#268BD2', selection: '#2AA198',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Green', hex: '#859900' },
            { name: 'Cyan', hex: '#2AA198' }, { name: 'Blue', hex: '#268BD2' },
            { name: 'Violet', hex: '#6C71C4' }, { name: 'Base1', hex: '#93A1A1' },
            { name: 'Red', hex: '#DC322F' }, { name: 'Magenta', hex: '#D33682' },
            { name: 'Orange', hex: '#CB4B16' }, { name: 'Yellow', hex: '#B58900' },
            { name: 'Base2', hex: '#EEE8D5' },
        ],
    },
    {
        id: 'everforest-dark', name: 'Everforest Dark', category: 'Community', enabled: true, isDark: true,
        bg: '#2D353B', fg: '#D3C6AA', surround: '#232A2E', border: '#A7C080', selection: '#7FBBB3',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Green', hex: '#A7C080' },
            { name: 'Blue', hex: '#7FBBB3' }, { name: 'Aqua', hex: '#83C092' },
            { name: 'Purple', hex: '#D699B6' }, { name: 'Gray', hex: '#859289' },
            { name: 'Red', hex: '#E67E80' }, { name: 'Orange', hex: '#E69875' },
            { name: 'Yellow', hex: '#DBBC7F' }, { name: 'Sage', hex: '#9DA9A0' },
            { name: 'Parchment', hex: '#D3C6AA' },
        ],
    },
    {
        id: 'rose-pine', name: 'Rosé Pine', category: 'Community', enabled: true, isDark: true,
        bg: '#191724', fg: '#E0DEF4', surround: '#191724', border: '#C4A7E7', selection: '#9CCFD8',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Foam', hex: '#9CCFD8' },
            { name: 'Pine', hex: '#31748F' }, { name: 'Iris', hex: '#C4A7E7' },
            { name: 'Rose', hex: '#EBBCBA' }, { name: 'Subtle', hex: '#908CAA' },
            { name: 'Love', hex: '#EB6F92' }, { name: 'Gold', hex: '#F6C177' },
            { name: 'Muted', hex: '#6E6A86' }, { name: 'Highlight', hex: '#524F67' },
            { name: 'Text', hex: '#E0DEF4' },
        ],
    },
    {
        id: 'warm-graph-cream', name: 'Warm Graph Cream', category: 'Community', enabled: true, isDark: false,
        bg: '#FEE7C4', fg: '#2A241E', surround: '#2C2721', border: '#B4690E', selection: '#D97706',
        palette: [
            { name: 'Ink (Adaptive)', hex: '#000000' }, { name: 'Green', hex: '#008000' },
            { name: 'Light Blue', hex: '#00C0FF' }, { name: 'Light Green', hex: '#00FF00' },
            { name: 'Blue', hex: '#3333CC' }, { name: 'Gray', hex: '#808080' },
            { name: 'Red', hex: '#FF0000' }, { name: 'Magenta', hex: '#FF00FF' },
            { name: 'Orange', hex: '#FF8000' }, { name: 'Yellow', hex: '#FFFF00' },
            { name: 'White', hex: '#FFFFFF' },
        ],
    },
];

export function findThemeById(id) {
    return STUDIO_THEMES.find((t) => t.id === id) || STUDIO_THEMES[0];
}

export function hexToRgb(hex) {
    const clean = (hex || '#000000').replace('#', '');
    return [
        parseInt(clean.slice(0, 2), 16) || 0,
        parseInt(clean.slice(2, 4), 16) || 0,
        parseInt(clean.slice(4, 6), 16) || 0,
    ];
}

/**
 * Adaptive ink display mapping matching Zournal++'s ScreenRenderTheme::adaptInkColor.
 */
export function adaptInkColor(hex, theme) {
    if (!theme || !theme.enabled) return hex || '#000000';
    const [r, g, b] = hexToRgb(hex);
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const chroma = maxC - minC;

    if (maxC <= 42 && chroma <= 24) {
        return theme.fg;
    }
    if (theme.isDark) {
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (lum < 78 && chroma > 24) {
            const boost = 0.36;
            const nr = Math.min(255, Math.round(r + (255 - r) * boost));
            const ng = Math.min(255, Math.round(g + (255 - g) * boost));
            const nb = Math.min(255, Math.round(b + (255 - b) * boost));
            return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
        }
    }
    return hex;
}

/**
 * Zero-readback GPU composite theme bake (~0.2ms, matches T2 doq-themes.js exact affine math).
 * Light themes (bg >= fg):  multiply(bg - fg) -> lighter(fg)
 * Dark themes  (fg >= bg):  difference(#FFF) -> multiply(fg - bg) -> lighter(bg)
 */
export function bakeThemeOnCanvas(ctx, width, height, theme) {
    if (!theme || !theme.enabled || width <= 0 || height <= 0) return;
    const [bR, bG, bB] = hexToRgb(theme.bg);
    const [fR, fG, fB] = hexToRgb(theme.fg);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1.0;

    // Guarantee opaque white paper behind any transparent pixels
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    if (bR >= fR && bG >= fG && bB >= fB) {
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = `rgb(${bR - fR}, ${bG - fG}, ${bB - fB})`;
        ctx.fillRect(0, 0, width, height);
        if (fR > 0 || fG > 0 || fB > 0) {
            ctx.globalCompositeOperation = 'lighter';
            ctx.fillStyle = `rgb(${fR}, ${fG}, ${fB})`;
            ctx.fillRect(0, 0, width, height);
        }
    } else {
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);

        const mR = Math.max(0, fR - bR);
        const mG = Math.max(0, fG - bG);
        const mB = Math.max(0, fB - bB);
        if (mR < 255 || mG < 255 || mB < 255) {
            ctx.globalCompositeOperation = 'multiply';
            ctx.fillStyle = `rgb(${mR}, ${mG}, ${mB})`;
            ctx.fillRect(0, 0, width, height);
        }
        if (bR > 0 || bG > 0 || bB > 0) {
            ctx.globalCompositeOperation = 'lighter';
            ctx.fillStyle = `rgb(${bR}, ${bG}, ${bB})`;
            ctx.fillRect(0, 0, width, height);
        }
    }

    ctx.restore();
}
