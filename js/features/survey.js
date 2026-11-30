/* ===========================================================
 * 问卷模块：创建 / 填写 / 本地结果收集
 * 依赖全局：getStorageKey / localforage / showModal / hideModal / showNotification
 * 数据键：getStorageKey('surveys') / getStorageKey('surveyAnswers')
 * 说明：纯本地应用，结果保存在当前浏览器、当前会话中，不跨设备同步。
 * =========================================================== */
(function () {
    'use strict';

    let surveys = [];
    let answers = [];
    let draftQuestions = [];
    let editingSurveyId = null;
    let fillSurveyId = '';
    let resultSurveyId = '';

    const QUESTION_TYPES = [
        { value: 'text', label: '单行文本' },
        { value: 'textarea', label: '多行文本' },
        { value: 'radio', label: '单选题' },
        { value: 'checkbox', label: '多选题' },
        { value: 'rating', label: '评分 1-5' }
    ];

    const $ = (id) => document.getElementById(id);

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function uid(prefix) {
        return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    }

    function notify(message, type) {
        if (typeof showNotification === 'function') showNotification(message, type || 'success');
    }

    function hasOptions(type) {
        return type === 'radio' || type === 'checkbox';
    }

    function parseOptions(text) {
        return String(text || '')
            .split(/[\n,，、]+/)
            .map(function (s) { return s.trim(); })
            .filter(Boolean);
    }

    function formatTime(ts) {
        const d = new Date(ts);
        if (isNaN(d.getTime())) return '—';
        return d.toLocaleString('zh-CN', {
            month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
        });
    }

    async function saveSurveys() {
        try {
            await localforage.setItem(getStorageKey('surveys'), surveys);
            window.surveys = surveys;
        } catch (e) {
            console.warn('[survey] 问卷保存失败', e);
            notify('问卷保存失败，请稍后重试', 'error');
        }
    }

    async function saveAnswers() {
        try {
            await localforage.setItem(getStorageKey('surveyAnswers'), answers);
            window.surveyAnswers = answers;
        } catch (e) {
            console.warn('[survey] 答卷保存失败', e);
            notify('答卷保存失败，请稍后重试', 'error');
        }
    }

    window.initSurveyData = async function () {
        try {
            const savedSurveys = await localforage.getItem(getStorageKey('surveys'));
            surveys = Array.isArray(savedSurveys) ? savedSurveys : [];
        } catch (e) {
            console.warn('[survey] 问卷读取失败', e);
            surveys = [];
        }
        try {
            const savedAnswers = await localforage.getItem(getStorageKey('surveyAnswers'));
            answers = Array.isArray(savedAnswers) ? savedAnswers : [];
        } catch (e) {
            console.warn('[survey] 答卷读取失败', e);
            answers = [];
        }

        surveys = surveys.map(function (s) {
            return {
                id: s.id || uid('sv'),
                title: s.title || '未命名问卷',
                description: s.description || '',
                questions: Array.isArray(s.questions) ? s.questions.map(function (q) {
                    return {
                        id: q.id || uid('svq'),
                        type: q.type || 'text',
                        label: q.label || '',
                        required: !!q.required,
                        options: Array.isArray(q.options) ? q.options.slice() : []
                    };
                }) : [],
                createdAt: s.createdAt || Date.now(),
                updatedAt: s.updatedAt || s.createdAt || Date.now()
            };
        });
        window.surveys = surveys;
        window.surveyAnswers = answers;
    };

    /* ---------------- 创建问卷 ---------------- */

    function renderBuilder() {
        const list = $('sv-question-list');
        if (!list) return;
        if (!draftQuestions.length) {
            list.innerHTML = '<div class="nf-empty">还没有题目，点「添加题目」开始吧</div>';
            return;
        }
        list.innerHTML = draftQuestions.map(function (q, index) {
            const withOptions = hasOptions(q.type);
            const typeOptions = QUESTION_TYPES.map(function (t) {
                return '<option value="' + t.value + '"' + (q.type === t.value ? ' selected' : '') + '>' + t.label + '</option>';
            }).join('');
            return '' +
                '<div class="sv-q-builder" data-id="' + escapeHtml(q.id) + '">' +
                '<div class="sv-q-head">' +
                '<span>题目 ' + (index + 1) + '</span>' +
                '<button type="button" class="nf-icon-btn danger" data-action="remove-q" title="删除题目"><i class="fas fa-trash"></i></button>' +
                '</div>' +
                '<input type="text" class="modal-input nf-input sv-q-label" value="' + escapeHtml(q.label) + '" placeholder="题目内容">' +
                '<div class="sv-q-meta">' +
                '<select class="modal-input nf-input sv-q-type">' + typeOptions + '</select>' +
                '<label class="sv-check"><input type="checkbox" class="sv-q-required"' + (q.required ? ' checked' : '') + '> 必填</label>' +
                '</div>' +
                '<textarea class="modal-textarea nf-input sv-q-options" style="display:' + (withOptions ? 'block' : 'none') + '" placeholder="每行一个选项，也可用逗号分隔">' + escapeHtml(q.options.join('\n')) + '</textarea>' +
                '</div>';
        }).join('');
    }

    function syncDraftFromDom() {
        const list = $('sv-question-list');
        if (!list) return;
        list.querySelectorAll('.sv-q-builder').forEach(function (row) {
            const q = draftQuestions.find(function (item) { return item.id === row.dataset.id; });
            if (!q) return;
            const labelEl = row.querySelector('.sv-q-label');
            const typeEl = row.querySelector('.sv-q-type');
            const requiredEl = row.querySelector('.sv-q-required');
            const optionsEl = row.querySelector('.sv-q-options');
            if (labelEl) q.label = labelEl.value.trim();
            if (typeEl) q.type = typeEl.value;
            if (requiredEl) q.required = requiredEl.checked;
            if (optionsEl) q.options = parseOptions(optionsEl.value);
        });
    }

    function clearBuilder() {
        editingSurveyId = null;
        draftQuestions = [];
        const titleEl = $('sv-title');
        const descEl = $('sv-desc');
        if (titleEl) titleEl.value = '';
        if (descEl) descEl.value = '';
        renderBuilder();
        updateSaveButton();
    }

    function updateSaveButton() {
        const btn = $('sv-save-survey');
        if (btn) btn.innerHTML = editingSurveyId
            ? '<i class="fas fa-check"></i> 更新问卷'
            : '<i class="fas fa-save"></i> 保存问卷';
    }

    async function handleAddQuestion() {
        syncDraftFromDom();
        draftQuestions.push({
            id: uid('svq'),
            type: 'text',
            label: '',
            required: false,
            options: []
        });
        renderBuilder();
        const list = $('sv-question-list');
        if (list) {
            const last = list.querySelector('.sv-q-builder:last-child .sv-q-label');
            if (last) last.focus();
        }
    }

    async function handleSaveSurvey() {
        syncDraftFromDom();
        const titleEl = $('sv-title');
        const descEl = $('sv-desc');
        const title = (titleEl && titleEl.value || '').trim();
        const description = (descEl && descEl.value || '').trim();

        if (!title) {
            notify('请填写问卷标题', 'warning');
            if (titleEl) titleEl.focus();
            return;
        }
        if (!draftQuestions.length) {
            notify('请至少添加一道题目', 'warning');
            return;
        }
        for (let i = 0; i < draftQuestions.length; i++) {
            const q = draftQuestions[i];
            if (!q.label) {
                notify('第 ' + (i + 1) + ' 题的题目标题不能为空', 'warning');
                return;
            }
            if (hasOptions(q.type) && q.options.length < 2) {
                notify('第 ' + (i + 1) + ' 题至少需要提供 2 个选项', 'warning');
                return;
            }
        }

        const now = Date.now();
        const wasEditing = !!editingSurveyId;
        const questions = draftQuestions.map(function (q) {
            return {
                id: q.id,
                type: q.type,
                label: q.label,
                required: !!q.required,
                options: hasOptions(q.type) ? q.options.slice() : []
            };
        });

        if (wasEditing) {
            const target = surveys.find(function (s) { return s.id === editingSurveyId; });
            if (target) {
                target.title = title;
                target.description = description;
                target.questions = questions;
                target.updatedAt = now;
            }
        } else {
            const id = uid('sv');
            surveys.push({
                id: id,
                title: title,
                description: description,
                questions: questions,
                createdAt: now,
                updatedAt: now
            });
            fillSurveyId = id;
            resultSurveyId = id;
        }

        await saveSurveys();
        clearBuilder();
        renderSurveySelects();
        renderManageList();
        notify(wasEditing ? '问卷已更新' : '问卷已创建', 'success');
    }

    function editSurvey(id) {
        const survey = surveys.find(function (s) { return s.id === id; });
        if (!survey) return;
        editingSurveyId = survey.id;
        const titleEl = $('sv-title');
        const descEl = $('sv-desc');
        if (titleEl) titleEl.value = survey.title;
        if (descEl) descEl.value = survey.description;
        draftQuestions = survey.questions.map(function (q) {
            return {
                id: q.id,
                type: q.type,
                label: q.label,
                required: !!q.required,
                options: (q.options || []).slice()
            };
        });
        renderBuilder();
        updateSaveButton();
        switchTab('create');
    }

    async function deleteSurvey(id) {
        const survey = surveys.find(function (s) { return s.id === id; });
        if (!survey) return;
        const count = answers.filter(function (a) { return a.surveyId === id; }).length;
        if (!confirm('确定删除问卷「' + survey.title + '」吗？\n\n该问卷的 ' + count + ' 份回答也会一起删除，此操作不可撤销。')) return;
        surveys = surveys.filter(function (s) { return s.id !== id; });
        answers = answers.filter(function (a) { return a.surveyId !== id; });
        await saveSurveys();
        await saveAnswers();
        if (editingSurveyId === id) clearBuilder();
        if (fillSurveyId === id) fillSurveyId = '';
        if (resultSurveyId === id) resultSurveyId = '';
        renderSurveySelects();
        renderManageList();
        notify('问卷已删除', 'success');
    }

    function renderManageList() {
        const listEl = $('sv-manage-list');
        if (!listEl) return;
        if (!surveys.length) {
            listEl.innerHTML = '<div class="nf-empty">还没有问卷</div>';
            return;
        }
        listEl.innerHTML = '<div class="sv-manage-title-label">已创建的问卷</div>' + surveys.map(function (s) {
            const count = answers.filter(function (a) { return a.surveyId === s.id; }).length;
            return '' +
                '<div class="sv-manage-item" data-id="' + escapeHtml(s.id) + '">' +
                '<div class="sv-manage-main">' +
                '<div class="sv-manage-name">' + escapeHtml(s.title) + '</div>' +
                '<div class="sv-manage-meta">' + s.questions.length + ' 道题 · ' + count + ' 份回答</div>' +
                '</div>' +
                '<div class="fc-list-actions">' +
                '<button type="button" class="nf-icon-btn" data-action="edit" title="编辑"><i class="fas fa-pen"></i></button>' +
                '<button type="button" class="nf-icon-btn danger" data-action="delete" title="删除"><i class="fas fa-trash"></i></button>' +
                '</div></div>';
        }).join('');
    }

    /* ---------------- 填写问卷 ---------------- */

    function renderSurveySelects() {
        const fillSelect = $('sv-fill-select');
        const resultSelect = $('sv-result-select');
        const options = surveys.length
            ? surveys.map(function (s) {
                return '<option value="' + escapeHtml(s.id) + '">' + escapeHtml(s.title) + '</option>';
            }).join('')
            : '<option value="">暂无问卷</option>';

        if (fillSelect) {
            fillSelect.innerHTML = options;
            if (surveys.some(function (s) { return s.id === fillSurveyId; })) fillSelect.value = fillSurveyId;
            else fillSurveyId = surveys.length ? surveys[0].id : '';
            if (fillSurveyId) fillSelect.value = fillSurveyId;
        }
        if (resultSelect) {
            resultSelect.innerHTML = options;
            if (surveys.some(function (s) { return s.id === resultSurveyId; })) resultSelect.value = resultSurveyId;
            else resultSurveyId = surveys.length ? surveys[0].id : '';
            if (resultSurveyId) resultSelect.value = resultSurveyId;
        }
        renderFillForm();
        renderResultsList();
    }

    function renderQuestionInput(q) {
        const qid = escapeHtml(q.id);
        const required = q.required ? '<span class="sv-req">*</span>' : '';
        let control = '';

        if (q.type === 'textarea') {
            control = '<textarea class="modal-textarea nf-input sv-answer" data-qid="' + qid + '" rows="3"></textarea>';
        } else if (q.type === 'radio') {
            control = '<div class="sv-options">' + q.options.map(function (opt, i) {
                return '<label class="sv-option"><input type="radio" name="sv_q_' + qid + '" class="sv-answer" data-qid="' + qid + '" value="' + escapeHtml(opt) + '">' +
                    '<span>' + escapeHtml(opt) + '</span></label>';
            }).join('') + '</div>';
        } else if (q.type === 'checkbox') {
            control = '<div class="sv-options">' + q.options.map(function (opt) {
                return '<label class="sv-option"><input type="checkbox" name="sv_q_' + qid + '" class="sv-answer" data-qid="' + qid + '" value="' + escapeHtml(opt) + '">' +
                    '<span>' + escapeHtml(opt) + '</span></label>';
            }).join('') + '</div>';
        } else if (q.type === 'rating') {
            control = '<select class="modal-input nf-input sv-answer" data-qid="' + qid + '">' +
                '<option value="">请选择评分</option>' +
                [1, 2, 3, 4, 5].map(function (n) {
                    return '<option value="' + n + '">' + n + ' 分</option>';
                }).join('') + '</select>';
        } else {
            control = '<input type="text" class="modal-input nf-input sv-answer" data-qid="' + qid + '" placeholder="请输入">';
        }

        return '<div class="sv-q" data-qid="' + qid + '">' +
            '<div class="sv-q-label-text">' + escapeHtml(q.label) + required + '</div>' + control + '</div>';
    }

    function renderFillForm() {
        const formEl = $('sv-fill-form');
        const emptyEl = $('sv-fill-empty');
        const submitWrap = $('sv-submit-wrap');
        if (!formEl) return;
        const survey = surveys.find(function (s) { return s.id === fillSurveyId; });
        if (!survey) {
            formEl.innerHTML = '';
            if (emptyEl) emptyEl.classList.remove('nf-hidden');
            if (submitWrap) submitWrap.style.display = 'none';
            return;
        }
        if (emptyEl) emptyEl.classList.add('nf-hidden');
        if (submitWrap) submitWrap.style.display = 'flex';
        formEl.innerHTML = '' +
            '<div class="sv-respondent">' +
            '<input type="text" id="sv-respondent" class="modal-input nf-input" placeholder="你的称呼（可选）">' +
            '</div>' +
            (survey.description ? '<div class="sv-desc">' + escapeHtml(survey.description) + '</div>' : '') +
            survey.questions.map(renderQuestionInput).join('') +
            '<div id="sv-fill-success" class="sv-success nf-hidden"><i class="fas fa-check-circle"></i> 提交成功，谢谢你！</div>';
    }

    async function handleSubmitSurvey() {
        const survey = surveys.find(function (s) { return s.id === fillSurveyId; });
        const formEl = $('sv-fill-form');
        if (!survey || !formEl) return;

        const valueMap = {};
        formEl.querySelectorAll('.sv-answer').forEach(function (el) {
            const qid = el.dataset.qid;
            if (el.type === 'checkbox') {
                if (!valueMap[qid]) valueMap[qid] = [];
                if (el.checked) valueMap[qid].push(el.value);
            } else if (el.type === 'radio') {
                if (el.checked) valueMap[qid] = el.value;
            } else {
                valueMap[qid] = (el.value || '').trim();
            }
        });

        const invalidIds = [];
        survey.questions.forEach(function (q) {
            if (!q.required) return;
            const v = valueMap[q.id];
            const empty = Array.isArray(v) ? v.length === 0 : !v;
            if (empty) invalidIds.push(q.id);
        });

        formEl.querySelectorAll('.sv-q').forEach(function (row) {
            row.classList.toggle('invalid', invalidIds.indexOf(row.dataset.qid) !== -1);
        });
        if (invalidIds.length) {
            notify('请完成标记为 * 的必填题目', 'warning');
            const first = formEl.querySelector('.sv-q.invalid');
            if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
            return;
        }

        const respondentEl = $('sv-respondent');
        answers.push({
            id: uid('sva'),
            surveyId: survey.id,
            respondent: (respondentEl && respondentEl.value || '').trim(),
            answers: valueMap,
            submittedAt: Date.now()
        });
        await saveAnswers();
        renderFillForm();
        renderResultsList();
        renderManageList();
        const success = $('sv-fill-success');
        if (success) {
            success.classList.remove('nf-hidden');
            success.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
        notify('答卷已提交', 'success');
    }

    /* ---------------- 查看结果 ---------------- */

    function answersFor(id) {
        return answers.filter(function (a) { return a.surveyId === id; })
            .sort(function (a, b) { return b.submittedAt - a.submittedAt; });
    }

    function renderResultsList() {
        const listEl = $('sv-results-list');
        if (!listEl) return;
        const survey = surveys.find(function (s) { return s.id === resultSurveyId; });
        if (!survey) {
            listEl.innerHTML = '<div class="nf-empty">还没有可查看结果的问卷</div>';
            return;
        }
        const rows = answersFor(survey.id);
        if (!rows.length) {
            listEl.innerHTML = '<div class="nf-empty">这份问卷还没有收到回答</div>';
            return;
        }
        listEl.innerHTML = rows.map(function (a) {
            const questionsHtml = survey.questions.map(function (q) {
                let v = a.answers ? a.answers[q.id] : '';
                if (Array.isArray(v)) v = v.join('、');
                if (q.type === 'rating' && v) v = v + ' 分';
                return '<div class="sv-result-row">' +
                    '<span class="sv-result-q">' + escapeHtml(q.label) + '</span>' +
                    '<span class="sv-result-v">' + escapeHtml(v || '—') + '</span></div>';
            }).join('');
            return '<div class="sv-result-card">' +
                '<div class="sv-result-head">' +
                '<span>' + escapeHtml(a.respondent || '匿名填写') + '</span>' +
                '<span>' + formatTime(a.submittedAt) + '</span>' +
                '</div>' + questionsHtml + '</div>';
        }).join('');
    }

    function csvCell(value) {
        return '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"';
    }

    function exportCsv() {
        const survey = surveys.find(function (s) { return s.id === resultSurveyId; });
        if (!survey) {
            notify('请先选择一份问卷', 'warning');
            return;
        }
        const rows = answersFor(survey.id);
        if (!rows.length) {
            notify('这份问卷还没有回答可导出', 'warning');
            return;
        }
        const header = ['填写者', '提交时间'].concat(survey.questions.map(function (q) { return q.label; }));
        const lines = [header.map(csvCell).join(',')];
        rows.forEach(function (a) {
            const values = [a.respondent || '匿名', formatTime(a.submittedAt)];
            survey.questions.forEach(function (q) {
                let v = a.answers ? a.answers[q.id] : '';
                if (Array.isArray(v)) v = v.join('、');
                if (q.type === 'rating' && v) v = v + ' 分';
                values.push(v == null ? '' : v);
            });
            lines.push(values.map(csvCell).join(','));
        });
        const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = (survey.title.replace(/[\\/:*?"<>|]/g, '_') || '问卷') + '-结果.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        notify('CSV 已导出', 'success');
    }

    async function clearResults() {
        const survey = surveys.find(function (s) { return s.id === resultSurveyId; });
        if (!survey) {
            notify('请先选择一份问卷', 'warning');
            return;
        }
        const count = answersFor(survey.id).length;
        if (!count) {
            notify('这份问卷还没有回答', 'info');
            return;
        }
        if (!confirm('确定清空问卷「' + survey.title + '」的 ' + count + ' 份回答吗？\n\n问卷题目会保留，此操作不可撤销。')) return;
        answers = answers.filter(function (a) { return a.surveyId !== survey.id; });
        await saveAnswers();
        renderResultsList();
        renderManageList();
        notify('回答已清空', 'success');
    }

    function switchTab(tab) {
        document.querySelectorAll('#survey-modal .nf-tab').forEach(function (btn) {
            btn.classList.toggle('active', btn.dataset.tab === tab);
        });
        ['fill', 'create', 'results'].forEach(function (name) {
            const view = $('sv-' + name + '-view');
            if (view) view.classList.toggle('nf-hidden', name !== tab);
        });
        if (tab === 'results') renderResultsList();
        if (tab === 'create') renderManageList();
    }

    window.initSurveyListeners = function () {
        const modal = $('survey-modal');
        const entry = $('survey-function');

        if (entry && !entry.dataset.initialized) {
            entry.dataset.initialized = 'true';
            const newBtn = entry.cloneNode(true);
            entry.parentNode.replaceChild(newBtn, entry);
            newBtn.addEventListener('click', function () {
                const adv = $('advanced-modal');
                if (adv) hideModal(adv);
                setTimeout(function () {
                    renderSurveySelects();
                    renderManageList();
                    renderBuilder();
                    switchTab('fill');
                    if (modal) showModal(modal);
                }, 150);
            });
        }

        const closeBtn = $('sv-close-btn');
        if (closeBtn && !closeBtn.dataset.initialized) {
            closeBtn.dataset.initialized = 'true';
            closeBtn.addEventListener('click', function () {
                if (modal) hideModal(modal);
            });
        }

        document.querySelectorAll('#survey-modal .nf-tab').forEach(function (btn) {
            if (btn.dataset.initialized) return;
            btn.dataset.initialized = 'true';
            btn.addEventListener('click', function () { switchTab(btn.dataset.tab); });
        });

        const fillSelect = $('sv-fill-select');
        if (fillSelect && !fillSelect.dataset.initialized) {
            fillSelect.dataset.initialized = 'true';
            fillSelect.addEventListener('change', function (e) {
                fillSurveyId = e.target.value;
                renderFillForm();
            });
        }
        const resultSelect = $('sv-result-select');
        if (resultSelect && !resultSelect.dataset.initialized) {
            resultSelect.dataset.initialized = 'true';
            resultSelect.addEventListener('change', function (e) {
                resultSurveyId = e.target.value;
                renderResultsList();
            });
        }
        const submitBtn = $('sv-submit');
        if (submitBtn && !submitBtn.dataset.initialized) {
            submitBtn.dataset.initialized = 'true';
            submitBtn.addEventListener('click', handleSubmitSurvey);
        }

        const addQBtn = $('sv-add-question');
        if (addQBtn && !addQBtn.dataset.initialized) {
            addQBtn.dataset.initialized = 'true';
            addQBtn.addEventListener('click', handleAddQuestion);
        }
        const saveSurveyBtn = $('sv-save-survey');
        if (saveSurveyBtn && !saveSurveyBtn.dataset.initialized) {
            saveSurveyBtn.dataset.initialized = 'true';
            saveSurveyBtn.addEventListener('click', handleSaveSurvey);
        }
        const clearBuilderBtn = $('sv-clear-builder');
        if (clearBuilderBtn && !clearBuilderBtn.dataset.initialized) {
            clearBuilderBtn.dataset.initialized = 'true';
            clearBuilderBtn.addEventListener('click', function () {
                if (draftQuestions.length && !confirm('确定清空当前编辑内容吗？')) return;
                clearBuilder();
            });
        }

        const builderList = $('sv-question-list');
        if (builderList && !builderList.dataset.initialized) {
            builderList.dataset.initialized = 'true';
            builderList.addEventListener('input', function (e) {
                const row = e.target.closest('.sv-q-builder');
                if (!row) return;
                const q = draftQuestions.find(function (item) { return item.id === row.dataset.id; });
                if (!q) return;
                if (e.target.classList.contains('sv-q-label')) q.label = e.target.value.trim();
                if (e.target.classList.contains('sv-q-options')) q.options = parseOptions(e.target.value);
            });
            builderList.addEventListener('change', function (e) {
                const row = e.target.closest('.sv-q-builder');
                if (!row) return;
                const q = draftQuestions.find(function (item) { return item.id === row.dataset.id; });
                if (!q) return;
                if (e.target.classList.contains('sv-q-required')) {
                    q.required = e.target.checked;
                } else if (e.target.classList.contains('sv-q-type')) {
                    syncDraftFromDom();
                    q.type = e.target.value;
                    if (hasOptions(q.type) && q.options.length < 2) q.options = ['选项 1', '选项 2'];
                    renderBuilder();
                }
            });
            builderList.addEventListener('click', function (e) {
                const btn = e.target.closest('button[data-action="remove-q"]');
                if (!btn) return;
                const row = btn.closest('.sv-q-builder');
                if (!row) return;
                draftQuestions = draftQuestions.filter(function (q) { return q.id !== row.dataset.id; });
                renderBuilder();
            });
        }

        const manageList = $('sv-manage-list');
        if (manageList && !manageList.dataset.initialized) {
            manageList.dataset.initialized = 'true';
            manageList.addEventListener('click', function (e) {
                const btn = e.target.closest('button[data-action]');
                if (!btn) return;
                const row = btn.closest('.sv-manage-item');
                if (!row) return;
                if (btn.dataset.action === 'edit') editSurvey(row.dataset.id);
                else if (btn.dataset.action === 'delete') deleteSurvey(row.dataset.id);
            });
        }

        const exportBtn = $('sv-export-csv');
        if (exportBtn && !exportBtn.dataset.initialized) {
            exportBtn.dataset.initialized = 'true';
            exportBtn.addEventListener('click', exportCsv);
        }
        const clearResultsBtn = $('sv-clear-results');
        if (clearResultsBtn && !clearResultsBtn.dataset.initialized) {
            clearResultsBtn.dataset.initialized = 'true';
            clearResultsBtn.addEventListener('click', clearResults);
        }
    };
})();
