/* ===========================================================
 * 拼字卡模块（自定义回复字卡多条拼接发送）
 * 文件名沿用 flashcards.js，内容已改为「拼接发送」实现。
 * 依赖全局：showModal / hideModal / showNotification / sendMessage
 * 数据来源：customReplies、window.customReplyGroups
 * =========================================================== */
(function () {
    'use strict';

    let selected = [];
    let groupFilter = '__all__';
    let keyword = '';

    const $ = (id) => document.getElementById(id);

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function notify(message, type) {
        if (typeof showNotification === 'function') showNotification(message, type || 'success');
    }

    function getReplies() {
        const list = (typeof customReplies !== 'undefined' && Array.isArray(customReplies))
            ? customReplies
            : (Array.isArray(window._customReplies) ? window._customReplies : []);
        let disabled = [];
        try {
            disabled = JSON.parse(localStorage.getItem('disabledReplyItems') || '[]');
            if (!Array.isArray(disabled)) disabled = [];
        } catch (e) { disabled = []; }
        return list
            .map(function (text, index) { return { index: index, text: String(text || '') }; })
            .filter(function (item) { return item.text && disabled.indexOf(item.text) === -1; });
    }

    function getGroups() {
        return Array.isArray(window.customReplyGroups) ? window.customReplyGroups : [];
    }

    function groupNamesFor(text) {
        return getGroups()
            .filter(function (g) { return g && !g.disabled && Array.isArray(g.items) && g.items.indexOf(text) !== -1; })
            .map(function (g) { return g.name || '未命名分组'; });
    }

    function mainText(text) {
        const parts = String(text).split('|');
        return (parts[0] || '').trim();
    }

    function subtitleText(text) {
        const parts = String(text).split('|');
        return parts.length > 1 ? parts[1].trim() : '';
    }

    function visibleItems() {
        return getReplies().filter(function (item) {
            const groups = groupNamesFor(item.text);
            if (groupFilter === '__ungrouped__' && groups.length) return false;
            if (groupFilter !== '__all__' && groupFilter !== '__ungrouped__') {
                const target = getGroups().find(function (g) { return String(g.id) === groupFilter; });
                const targetName = target ? (target.name || '未命名分组') : '';
                if (groups.indexOf(targetName) === -1) return false;
            }
            if (keyword) {
                return (item.text || '').toLowerCase().indexOf(keyword) !== -1;
            }
            return true;
        });
    }

    function isSelected(index) {
        return selected.some(function (item) { return item.index === index; });
    }

    function renderFilterOptions() {
        const select = $('rc-group-filter');
        if (!select) return;
        const groups = getGroups().filter(function (g) { return g && !g.disabled; });
        select.innerHTML = '<option value="__all__">全部分组</option>' +
            '<option value="__ungrouped__">未分组</option>' +
            groups.map(function (g) {
                return '<option value="' + escapeHtml(g.id) + '">' + escapeHtml(g.name || '未命名分组') + '</option>';
            }).join('');
        select.value = groupFilter;
    }

    function renderList() {
        const listEl = $('rc-list');
        if (!listEl) return;
        const items = visibleItems();
        if (!items.length) {
            listEl.innerHTML = '<div class="nf-empty"><i class="fas fa-comment-dots"></i>没有可拼接的字卡，去「自定义回复」添加一些吧</div>';
            return;
        }
        listEl.innerHTML = items.map(function (item) {
            const chosen = isSelected(item.index);
            const subtitle = subtitleText(item.text);
            const groups = groupNamesFor(item.text);
            const order = selected.findIndex(function (s) { return s.index === item.index; }) + 1;
            return '' +
                '<button type="button" class="rc-item' + (chosen ? ' selected' : '') + '" data-index="' + item.index + '">' +
                '<span class="rc-check">' + (chosen ? order : '') + '</span>' +
                '<span class="rc-item-body">' +
                '<span class="rc-item-text">' + escapeHtml(mainText(item.text) || item.text) + '</span>' +
                (subtitle ? '<span class="rc-item-sub">' + escapeHtml(subtitle) + '</span>' : '') +
                (groups.length ? '<span class="rc-item-groups">' + escapeHtml(groups.join(' · ')) + '</span>' : '') +
                '</span></button>';
        }).join('');
    }

    function renderSelected() {
        const listEl = $('rc-selected-list');
        const countEl = $('rc-selected-count');
        if (!listEl) return;
        if (countEl) countEl.textContent = selected.length + ' 张';
        if (!selected.length) {
            listEl.innerHTML = '<div class="rc-selected-empty">点击上方字卡加入这里，可调整顺序</div>';
            return;
        }
        listEl.innerHTML = selected.map(function (item, i) {
            return '' +
                '<div class="rc-chip" data-index="' + item.index + '">' +
                '<span class="rc-chip-order">' + (i + 1) + '</span>' +
                '<span class="rc-chip-text">' + escapeHtml(mainText(item.text) || item.text) + '</span>' +
                '<span class="rc-chip-actions">' +
                '<button type="button" class="nf-icon-btn" data-action="up" title="上移"' + (i === 0 ? ' disabled' : '') + '><i class="fas fa-chevron-up"></i></button>' +
                '<button type="button" class="nf-icon-btn" data-action="down" title="下移"' + (i === selected.length - 1 ? ' disabled' : '') + '><i class="fas fa-chevron-down"></i></button>' +
                '<button type="button" class="nf-icon-btn danger" data-action="remove" title="移除"><i class="fas fa-times"></i></button>' +
                '</span></div>';
        }).join('');
    }

    function separator() {
        const select = $('rc-separator');
        const type = select ? select.value : 'none';
        if (type === 'space') return ' ';
        if (type === 'newline') return '\n';
        if (type === 'custom') {
            const input = $('rc-custom-sep');
            return input ? input.value : '';
        }
        return '';
    }

    function composedText() {
        return selected.map(function (item) { return mainText(item.text) || item.text; }).join(separator());
    }

    function renderPreview() {
        const preview = $('rc-preview');
        if (!preview) return;
        const text = composedText();
        preview.textContent = text || '选择字卡后，这里会显示拼接结果';
        preview.classList.toggle('is-empty', !text);
    }

    function renderAll() {
        renderFilterOptions();
        renderList();
        renderSelected();
        renderPreview();
    }

    function toggleItem(index) {
        const item = getReplies().find(function (r) { return r.index === index; });
        if (!item) return;
        const at = selected.findIndex(function (s) { return s.index === index; });
        if (at === -1) selected.push(item);
        else selected.splice(at, 1);
        renderList();
        renderSelected();
        renderPreview();
    }

    function moveSelected(index, direction) {
        const at = selected.findIndex(function (s) { return s.index === index; });
        if (at === -1) return;
        const to = at + direction;
        if (to < 0 || to >= selected.length) return;
        const item = selected.splice(at, 1)[0];
        selected.splice(to, 0, item);
        renderList();
        renderSelected();
        renderPreview();
    }

    function removeSelected(index) {
        selected = selected.filter(function (s) { return s.index !== index; });
        renderList();
        renderSelected();
        renderPreview();
    }

    function doSend() {
        const text = composedText();
        if (!text) {
            notify('请先选择至少一张字卡', 'warning');
            return;
        }
        if (typeof sendMessage !== 'function') {
            notify('发送功能暂不可用', 'error');
            return;
        }
        sendMessage(text, 'normal');
        const modal = $('reply-composer-modal');
        if (modal) hideModal(modal);
        notify('已发送拼接消息', 'success');
    }

    function doInsert() {
        const text = composedText();
        if (!text) {
            notify('请先选择至少一张字卡', 'warning');
            return;
        }
        const input = $('message-input');
        if (!input) {
            notify('找不到输入框', 'error');
            return;
        }
        input.value = input.value ? input.value + '\n' + text : text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
        const modal = $('reply-composer-modal');
        if (modal) hideModal(modal);
        notify('已填入输入框，可继续编辑', 'success');
    }

    function initReplyComposerListeners() {
        const modal = $('reply-composer-modal');
        const entry = $('reply-composer-function');

        if (entry && !entry.dataset.initialized) {
            entry.dataset.initialized = 'true';
            const newBtn = entry.cloneNode(true);
            entry.parentNode.replaceChild(newBtn, entry);
            newBtn.addEventListener('click', function () {
                const adv = $('advanced-modal');
                if (adv) hideModal(adv);
                setTimeout(function () {
                    renderAll();
                    if (modal) showModal(modal);
                }, 150);
            });
        }

        const closeBtn = $('rc-close');
        if (closeBtn && !closeBtn.dataset.initialized) {
            closeBtn.dataset.initialized = 'true';
            closeBtn.addEventListener('click', function () {
                if (modal) hideModal(modal);
            });
        }

        const filterEl = $('rc-group-filter');
        if (filterEl && !filterEl.dataset.initialized) {
            filterEl.dataset.initialized = 'true';
            filterEl.addEventListener('change', function (e) {
                groupFilter = e.target.value;
                renderList();
            });
        }
        const searchEl = $('rc-search');
        if (searchEl && !searchEl.dataset.initialized) {
            searchEl.dataset.initialized = 'true';
            searchEl.addEventListener('input', function (e) {
                keyword = (e.target.value || '').trim().toLowerCase();
                renderList();
            });
        }

        const listEl = $('rc-list');
        if (listEl && !listEl.dataset.initialized) {
            listEl.dataset.initialized = 'true';
            listEl.addEventListener('click', function (e) {
                const item = e.target.closest('.rc-item');
                if (item) toggleItem(Number(item.dataset.index));
            });
        }

        const selectedEl = $('rc-selected-list');
        if (selectedEl && !selectedEl.dataset.initialized) {
            selectedEl.dataset.initialized = 'true';
            selectedEl.addEventListener('click', function (e) {
                const btn = e.target.closest('button[data-action]');
                if (!btn || btn.disabled) return;
                const chip = btn.closest('.rc-chip');
                if (!chip) return;
                const index = Number(chip.dataset.index);
                if (btn.dataset.action === 'up') moveSelected(index, -1);
                else if (btn.dataset.action === 'down') moveSelected(index, 1);
                else if (btn.dataset.action === 'remove') removeSelected(index);
            });
        }

        const sepEl = $('rc-separator');
        if (sepEl && !sepEl.dataset.initialized) {
            sepEl.dataset.initialized = 'true';
            sepEl.addEventListener('change', function () {
                const custom = $('rc-custom-sep');
                if (custom) custom.style.display = sepEl.value === 'custom' ? 'block' : 'none';
                renderPreview();
            });
        }
        const customSepEl = $('rc-custom-sep');
        if (customSepEl && !customSepEl.dataset.initialized) {
            customSepEl.dataset.initialized = 'true';
            customSepEl.addEventListener('input', renderPreview);
        }

        const clearBtn = $('rc-clear');
        if (clearBtn && !clearBtn.dataset.initialized) {
            clearBtn.dataset.initialized = 'true';
            clearBtn.addEventListener('click', function () {
                selected = [];
                renderList();
                renderSelected();
                renderPreview();
            });
        }
        const sendBtn = $('rc-send');
        if (sendBtn && !sendBtn.dataset.initialized) {
            sendBtn.dataset.initialized = 'true';
            sendBtn.addEventListener('click', doSend);
        }
        const insertBtn = $('rc-insert');
        if (insertBtn && !insertBtn.dataset.initialized) {
            insertBtn.dataset.initialized = 'true';
            insertBtn.addEventListener('click', doInsert);
        }
    }

    window.initReplyComposerListeners = initReplyComposerListeners;
    window.replyComposer = {
        render: renderAll,
        getSelectionCount: function () { return selected.length; }
    };
})();
