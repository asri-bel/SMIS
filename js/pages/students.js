/* ==========================================================
   FILE: js/pages/students.js
   PAGE: STUDENTS  (view id: students)
   Sidebar: "Students" | Roles: principal, admin
   Student records list + search/filter, add/edit student form,
   class change, administrative lists export (CSV / PDF).
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // ============ STUDENTS (UC1 + EXTENSION ADMINISTRATIVE LISTS) ============
  renderStudents() {
    const d = DataStore.get();
    const canEdit = ['admin', 'principal'].includes(Auth.currentUser.role);
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Student Records</h3>
          <div class="flex gap-2 flex-wrap">
            <input type="text" id="stu-search" class="form-control" style="width:190px;" placeholder="ID or name..." oninput="UI.filterStudents()">
            <select id="stu-class-filter" class="form-control" style="width:150px;" onchange="UI.filterStudents()">
              <option value="">All Classes</option>
              ${d.classes.map(c => `<option value="${c.id}">${Security.esc(c.name)}</option>`).join('')}
            </select>
            <select id="stu-year-filter" class="form-control" style="width:140px;" onchange="UI.filterStudents()">
              <option value="">All Years</option>
              ${d.academicYears.map(y => `<option value="${y}">${Security.esc(y)}</option>`).join('')}
            </select>
            ${canEdit ? `<button type="button" class="btn btn-outline" onclick="UI.openAdminListsModal()">Generate List</button>` : ''}
            ${canEdit ? `<button type="button" class="btn btn-primary" onclick="UI.openStudentForm()">Add Student</button>` : ''}
          </div>
        </div>
        <div class="card-body" id="stu-table">${this.renderStudentsTable(d.students)}</div>
      </div>
    `;
  },

  // Draws the students table page/section into #main-content.
  renderStudentsTable(list) {
    const d = DataStore.get();
    const canEdit = ['admin', 'principal'].includes(Auth.currentUser.role);
    if (!list.length) return '<div class="empty-state">No students found.</div>';
    return `
      <table><thead><tr><th>ID</th><th>Name</th><th>Class</th><th>Guardian</th><th>Transport</th><th>Year</th><th>Actions</th></tr></thead><tbody>
        ${list.map(s => {
          const cls = d.classes.find(c => c.id === s.classId);
          return `<tr>
            <td>${Security.esc(s.id)}</td>
            <td><strong>${Security.esc(s.firstName)} ${Security.esc(s.lastName)}</strong></td>
            <td>${cls ? Security.esc(cls.name) : '—'}</td>
            <td>${Security.esc(s.guardian)} (${Security.esc(s.guardianPhone)})</td>
            <td>${s.transport ? `<span class="badge badge-success">Yes</span>` : `<span class="badge badge-secondary">No</span>`}</td>
            <td>${Security.esc(s.academicYear)}</td>
            <td class="table-actions">
              <button type="button" class="btn btn-outline btn-sm" onclick="UI.viewStudentRecord('${s.id}')">View</button>
              ${canEdit ? `<button type="button" class="btn btn-outline btn-sm" onclick="UI.openStudentForm('${s.id}')">Edit</button>` : ''}
              ${canEdit ? `<button type="button" class="btn btn-outline btn-sm" onclick="UI.openClassChange('${s.id}')">Change Class</button>` : ''}
            </td>
          </tr>`;
        }).join('')}
      </tbody></table>
    `;
  },

  // Filters the displayed students rows using the search/filter inputs.
  filterStudents() {
    const q = (document.getElementById('stu-search')?.value || '').toLowerCase();
    const clsId = document.getElementById('stu-class-filter')?.value || '';
    const yr = document.getElementById('stu-year-filter')?.value || '';
    const filtered = DataStore.get().students.filter(s => {
      const matchQ = `${s.id} ${s.firstName} ${s.lastName}`.toLowerCase().includes(q);
      const matchC = !clsId || s.classId === clsId;
      const matchY = !yr || s.academicYear === yr;
      return matchQ && matchC && matchY;
    });
    document.getElementById('stu-table').innerHTML = this.renderStudentsTable(filtered);
  },

  // View student record.
  viewStudentRecord(id) {
    const d = DataStore.get();
    const s = d.students.find(x => x.id === id);
    if (!s) return;
    const cls = d.classes.find(c => c.id === s.classId);
    const hist = s.classHistory || [];
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>Student Profile — ${Security.esc(s.firstName)} ${Security.esc(s.lastName)} (${Security.esc(s.id)})</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="confidential-banner"><span>Confidential Student Record</span><span>Year: ${Security.esc(s.academicYear)}</span></div>
          <p class="text-xs mb-2"><strong>Class:</strong> ${cls ? Security.esc(cls.name) : '—'} • <strong>DOB:</strong> ${Security.esc(s.dob || '—')}</p>
          <p class="text-xs mb-4"><strong>Guardian:</strong> ${Security.esc(s.guardian)} (${Security.esc(s.guardianPhone)}) • <strong>Transport:</strong> ${s.transport ? `Yes (${Security.esc(s.stop)})` : 'No'}</p>
          <h4 class="text-xs font-bold uppercase text-slate-500 mb-2">Class Change History</h4>
          ${hist.length ? `<table><thead><tr><th>Date</th><th>From</th><th>To</th><th>Reason</th><th>By</th></tr></thead><tbody>
            ${hist.map(h => `<tr><td>${Security.esc(h.date)}</td><td>${Security.esc(h.fromClass)}</td><td>${Security.esc(h.toClass)}</td><td>${Security.esc(h.reason)}</td><td>${Security.esc(h.changedBy)}</td></tr>`).join('')}
          </tbody></table>` : '<div class="empty-state">No class changes recorded yet.</div>'}
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Opens the "student" popup form.
  openStudentForm(id = null) {
    const d = DataStore.get();
    const s = id ? d.students.find(x => x.id === id) : null;
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>${s ? 'Edit Student' : 'Add Student'}</h3><button type="button" class="close-btn" onclick="UI.closeStudentFormModal(this)">&times;</button></div>
        <div class="modal-body">
          <div id="sf-err"></div>
          <div class="form-row">
            <div class="form-group"><label>Student ID <span class="req-star">*</span></label><input id="sf-id" class="form-control" value="${Security.esc(s ? s.id : 'STU' + String(d.students.length + 1).padStart(3,'0'))}" ${s ? 'readonly' : ''} oninput="UI.syncStudentFormBtn()"></div>
            <div class="form-group"><label>Academic Year <span class="req-star">*</span></label><select id="sf-year" class="form-control">${d.academicYears.map(y => `<option ${s && s.academicYear === y ? 'selected' : ''}>${y}</option>`).join('')}</select></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>First Name <span class="req-star">*</span></label><input id="sf-fn" class="form-control" value="${Security.esc(s ? s.firstName : '')}" oninput="UI.syncStudentFormBtn()"></div>
            <div class="form-group"><label>Last Name <span class="req-star">*</span></label><input id="sf-ln" class="form-control" value="${Security.esc(s ? s.lastName : '')}" oninput="UI.syncStudentFormBtn()"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Date of Birth</label><input type="date" id="sf-dob" class="form-control" value="${Security.esc(s ? s.dob || '2012-01-01' : '2012-01-01')}"></div>
            <div class="form-group"><label>Class <span class="req-star">*</span></label><select id="sf-cls" class="form-control">${d.classes.filter(c => c.active !== false).map(c => {
              const cnt = d.students.filter(st => st.classId === c.id && st.id !== id).length;
              return `<option value="${c.id}" ${s && s.classId === c.id ? 'selected' : ''}>${Security.esc(c.name)} (${cnt}/${c.capacity || 25})</option>`;
            }).join('')}</select></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Guardian Name <span class="req-star">*</span></label><input id="sf-gd" class="form-control" value="${Security.esc(s ? s.guardian : '')}" oninput="UI.syncStudentFormBtn()"></div>
            <div class="form-group"><label>Guardian Phone <span class="req-star">*</span></label><input id="sf-ph" class="form-control" value="${Security.esc(s ? s.guardianPhone : '')}" oninput="UI.syncStudentFormBtn()"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Transport</label><select id="sf-tr" class="form-control"><option value="true" ${s && s.transport ? 'selected' : ''}>Yes</option><option value="false" ${s && !s.transport ? 'selected' : ''}>No</option></select></div>
            <div class="form-group"><label>Transport Stop</label><input id="sf-st" class="form-control" value="${Security.esc(s ? s.stop : '')}"></div>
          </div>
          ${s && (s.classHistory || []).length ? `<div class="mt-2 p-2.5 rounded bg-slate-50 border border-slate-200 text-xs"><strong>Class History (${s.classHistory.length}):</strong> ${s.classHistory.map(h => `${Security.esc(h.date)} → ${Security.esc(h.toClass)} (${Security.esc(h.reason)})`).join(' | ')}</div>` : ''}
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="UI.closeStudentFormModal(this)">Cancel</button>
          <button type="button" id="sf-save-btn" class="btn btn-primary" disabled onclick="UI.saveStudent(${s ? `'${id}'` : 'null'})">Save</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    this.syncStudentFormBtn();
  },

  // Closes/finishes: student form modal.
  closeStudentFormModal(btn) {
    this.confirmDialog('Unsaved Changes', 'Leave student form? Any unsaved changes will be discarded.', () => {
      btn.closest('.modal-overlay').remove();
    }, 'Leave', 'btn-danger');
  },

  // Enables the submit button only when the student form form is valid.
  syncStudentFormBtn() {
    const sid = document.getElementById('sf-id')?.value.trim();
    const fn = document.getElementById('sf-fn')?.value.trim();
    const ln = document.getElementById('sf-ln')?.value.trim();
    const gd = document.getElementById('sf-gd')?.value.trim();
    const ph = document.getElementById('sf-ph')?.value.trim();
    const btn = document.getElementById('sf-save-btn');
    if (btn) btn.disabled = !(sid && fn && ln && gd && ph);
  },

  // Validates the form, saves student in DataStore, writes audit/notification, refreshes page.
  saveStudent(id) {
    const d = DataStore.get();
    const sid = document.getElementById('sf-id').value.trim();
    const fn = document.getElementById('sf-fn').value.trim();
    const ln = document.getElementById('sf-ln').value.trim();
    const dob = document.getElementById('sf-dob').value;
    const gd = document.getElementById('sf-gd').value.trim();
    const ph = document.getElementById('sf-ph').value.trim();
    const tr = document.getElementById('sf-tr').value === 'true';
    const st = document.getElementById('sf-st').value.trim();
    const clsId = document.getElementById('sf-cls').value;

    if (!sid || !fn || !ln || !gd || !ph) {
      document.getElementById('sf-err').innerHTML = `<div class="alert alert-danger">All * mandatory fields must be filled.</div>`;
      return;
    }

    if (!id) {
      const dup = d.students.find(x =>
        x.id.toLowerCase() === sid.toLowerCase() ||
        (x.firstName.toLowerCase() === fn.toLowerCase() && x.lastName.toLowerCase() === ln.toLowerCase() && x.dob === dob)
      );
      if (dup) {
        const dupCls = d.classes.find(c => c.id === dup.classId);
        document.getElementById('sf-err').innerHTML = `
          <div class="alert alert-warning">
            <strong>Duplicate Student Detected (E2):</strong> Existing record <strong>${Security.esc(dup.id)}</strong> — ${Security.esc(dup.firstName)} ${Security.esc(dup.lastName)} (${dupCls ? Security.esc(dupCls.name) : ''}, Guardian: ${Security.esc(dup.guardian)}).
            <div class="mt-2 flex gap-2">
              <button type="button" class="btn btn-primary btn-sm" onclick="document.querySelector('.modal-overlay').remove();UI.openStudentForm('${dup.id}')">Open Existing Record</button>
              <button type="button" class="btn btn-outline btn-sm" onclick="document.querySelector('.modal-overlay').remove()">Cancel</button>
            </div>
          </div>
        `;
        return;
      }
    }

    const targetCls = d.classes.find(c => c.id === clsId);
    const enrolledCount = d.students.filter(st => st.classId === clsId && st.id !== id).length;
    if (targetCls && enrolledCount >= (targetCls.capacity || 25)) {
      document.getElementById('sf-err').innerHTML = `<div class="alert alert-danger">Class <strong>${Security.esc(targetCls.name)}</strong> is at full capacity (${targetCls.capacity || 25}).</div>`;
      return;
    }

    this.confirmDialog('Confirm Student Record', `Save student ${fn} ${ln} (${sid})?`, async () => {
      const payload = {
        firstName: fn,
        lastName: ln,
        gender: 'F',
        dob,
        classId: clsId,
        guardian: gd,
        guardianPhone: ph,
        address: '',
        academicYear: document.getElementById('sf-year').value,
        transport: tr,
        stop: tr ? st : ''
      };

      if (DataStore.online) {
        try {
          if (id) {
            await ApiClient.post('students.php', 'update', { id, ...payload });
          } else {
            await ApiClient.post('students.php', 'create', payload);
          }
          await DataStore.refresh();
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
        document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
        this.renderStudents();
        this.toast('Student saved.', 'success');
        return;
      }

      const rec = {
        id: sid,
        ...payload
      };

      if (id) {
        const idx = d.students.findIndex(x => x.id === id);
        const prev = d.students[idx];
        const history = [...(prev.classHistory || [])];
        if (prev.classId !== clsId) {
          const oldC = d.classes.find(c => c.id === prev.classId);
          history.push({ fromClass: oldC ? oldC.name : prev.classId, toClass: targetCls ? targetCls.name : clsId, date: new Date().toISOString().split('T')[0], reason: 'Updated in student form', changedBy: Auth.currentUser.name });
        }
        d.students[idx] = { ...prev, ...rec, classHistory: history };
        DataStore.logAudit(Auth.currentUser.id, 'UPDATE', 'Student', id, `Updated ${fn} ${ln}`);
      } else {
        rec.classHistory = [{ fromClass: 'None', toClass: targetCls ? targetCls.name : clsId, date: new Date().toISOString().split('T')[0], reason: 'New registration', changedBy: Auth.currentUser.name }];
        d.students.push(rec);
        DataStore.logAudit(Auth.currentUser.id, 'CREATE', 'Student', sid, `Registered ${fn} ${ln}`);
      }
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderStudents();
      this.toast('Student saved.', 'success');
    });
  },

  // Opens the class change popup window.
  openClassChange(id) {
    const d = DataStore.get();
    const s = d.students.find(x => x.id === id);
    if (!s) return;
    const currCls = d.classes.find(c => c.id === s.classId);
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>Change Class — ${Security.esc(s.firstName)} ${Security.esc(s.lastName)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div id="cc-err"></div>
          <p class="text-xs text-slate-600 mb-3">Current Class: <strong>${currCls ? Security.esc(currCls.name) : s.classId}</strong></p>
          <div class="form-group">
            <label>Target Class <span class="req-star">*</span></label>
            <select id="cc-cls" class="form-control">
              ${d.classes.filter(c => c.id !== s.classId && c.active !== false).map(c => {
                const cnt = d.students.filter(st => st.classId === c.id).length;
                const cap = c.capacity || 25;
                return `<option value="${c.id}">${Security.esc(c.name)} — ${cnt}/${cap} seats</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Transfer Reason <span class="req-star">*</span></label>
            <textarea id="cc-rsn" class="form-control" oninput="UI.syncClassChangeBtn()"></textarea>
          </div>
          ${(s.classHistory || []).length ? `<div class="p-2.5 rounded bg-slate-50 border border-slate-200 text-xs"><strong>Previous Transfers:</strong> ${s.classHistory.map(h => `${Security.esc(h.date)}: ${Security.esc(h.fromClass)} → ${Security.esc(h.toClass)}`).join(' • ')}</div>` : ''}
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" id="cc-save-btn" class="btn btn-primary" disabled onclick="UI.saveClassChange('${id}')">Save Class Change</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Enables the submit button only when the class change form is valid.
  syncClassChangeBtn() {
    const rsn = document.getElementById('cc-rsn')?.value.trim();
    const btn = document.getElementById('cc-save-btn');
    if (btn) btn.disabled = !rsn;
  },

  // Validates the form, saves class change in DataStore, writes audit/notification, refreshes page.
  saveClassChange(id) {
    const d = DataStore.get();
    const s = d.students.find(x => x.id === id);
    const targetId = document.getElementById('cc-cls').value;
    const rsn = document.getElementById('cc-rsn').value.trim();
    if (!rsn) {
      document.getElementById('cc-err').innerHTML = `<div class="alert alert-danger">Reason is required.</div>`;
      return;
    }
    const targetCls = d.classes.find(c => c.id === targetId);
    const enrolled = d.students.filter(st => st.classId === targetId).length;
    const cap = targetCls?.capacity || 25;
    if (enrolled >= cap) {
      document.getElementById('cc-err').innerHTML = `<div class="alert alert-danger"><strong>Target Class Full (E3):</strong> ${Security.esc(targetCls.name)} has reached capacity (${enrolled}/${cap}). Transfer blocked.</div>`;
      return;
    }

    this.confirmDialog('Confirm Class Change', `Transfer ${s.firstName} ${s.lastName} to ${targetCls.name}?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('students.php', 'assignClass', { studentId: id, classId: targetId, reason: rsn });
          await DataStore.refresh();
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
        document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
        this.renderStudents();
        this.toast('Class change recorded.', 'success');
        return;
      }

      const oldCls = d.classes.find(c => c.id === s.classId);
      s.classHistory = s.classHistory || [];
      s.classHistory.push({
        fromClass: oldCls ? oldCls.name : s.classId,
        toClass: targetCls.name,
        date: new Date().toISOString().split('T')[0],
        reason: rsn,
        changedBy: Auth.currentUser.name
      });
      s.classId = targetId;
      DataStore.logAudit(Auth.currentUser.id, 'TRANSFER', 'Student', id, `Transferred to ${targetCls.name}: ${rsn}`);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderStudents();
      this.toast('Class change recorded.', 'success');
    });
  },

  // Opens the "admin lists" popup window.
  openAdminListsModal() {
    const d = DataStore.get();
    const wrap = document.createElement('div');
    wrap.className = 'modal-overlay';
    wrap.innerHTML = `
      <div class="modal modal-lg">
        <div class="modal-header"><h3>Generate Administrative Lists</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="form-row-3 mb-4">
            <div class="form-group">
              <label>List Type <span class="req-star">*</span></label>
              <select id="al-type" class="form-control" onchange="UI.refreshAdminListPreview()">
                <option value="class_list">Class List</option>
                <option value="guardian_contacts">Guardian Contacts</option>
                <option value="transport_students">Students Using School Transport</option>
              </select>
            </div>
            <div class="form-group">
              <label>Class Filter</label>
              <select id="al-cls" class="form-control" onchange="UI.refreshAdminListPreview()">
                <option value="">All Classes</option>
                ${d.classes.map(c => `<option value="${c.id}">${Security.esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>Academic Year</label>
              <select id="al-yr" class="form-control" onchange="UI.refreshAdminListPreview()">
                <option value="">All Years</option>
                ${d.academicYears.map(y => `<option value="${y}">${Security.esc(y)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div id="al-preview"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="UI.exportAdminList('csv')">Export CSV</button>
          <button type="button" class="btn btn-outline" onclick="UI.exportAdminList('pdf')">Export PDF</button>
          <button type="button" class="btn btn-primary" onclick="window.print()">Print</button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    this.refreshAdminListPreview();
  },

  // Get filtered admin list data.
  getFilteredAdminListData() {
    const d = DataStore.get();
    const type = document.getElementById('al-type')?.value || 'class_list';
    const clsId = document.getElementById('al-cls')?.value || '';
    const yr = document.getElementById('al-yr')?.value || '';
    let list = d.students.filter(s => (!clsId || s.classId === clsId) && (!yr || s.academicYear === yr));
    if (type === 'transport_students') list = list.filter(s => s.transport);
    return { type, clsId, yr, list };
  },

  // Refresh admin list preview.
  refreshAdminListPreview() {
    const d = DataStore.get();
    const { type, list } = this.getFilteredAdminListData();
    const box = document.getElementById('al-preview');
    if (!box) return;
    if (!list.length) {
      box.innerHTML = `<div class="confidential-banner"><span>Confidential</span><span>Filtered Preview</span></div><div class="empty-state">No results match the selected filters.</div>`;
      return;
    }
    const headers = type === 'guardian_contacts'
      ? ['ID', 'Student', 'Class', 'Guardian', 'Phone']
      : type === 'transport_students'
      ? ['ID', 'Student', 'Class', 'Stop', 'Guardian Phone']
      : ['ID', 'Student', 'Class', 'Academic Year', 'Transport'];

    const rows = list.map(s => {
      const c = d.classes.find(x => x.id === s.classId);
      const cname = c ? c.name : '—';
      if (type === 'guardian_contacts') return [s.id, `${s.firstName} ${s.lastName}`, cname, s.guardian, s.guardianPhone];
      if (type === 'transport_students') return [s.id, `${s.firstName} ${s.lastName}`, cname, s.stop || '—', s.guardianPhone];
      return [s.id, `${s.firstName} ${s.lastName}`, cname, s.academicYear, s.transport ? 'Yes' : 'No'];
    });

    box.innerHTML = `
      <div class="confidential-banner"><span>Confidential — Personal Data</span><span>${rows.length} Record(s)</span></div>
      <table><thead><tr>${headers.map(h => `<th>${Security.esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r => `<tr>${r.map(v => `<td>${Security.esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    `;
  },

  // Export admin list.
  exportAdminList(fmt) {
    const d = DataStore.get();
    const { type, list } = this.getFilteredAdminListData();
    if (!list.length) { this.toast('No results to export.', 'warning'); return; }
    const headers = type === 'guardian_contacts'
      ? ['ID', 'Student', 'Class', 'Guardian', 'Phone']
      : type === 'transport_students'
      ? ['ID', 'Student', 'Class', 'Stop', 'Guardian Phone']
      : ['ID', 'Student', 'Class', 'Academic Year', 'Transport'];
    const rows = list.map(s => {
      const c = d.classes.find(x => x.id === s.classId);
      const cname = c ? c.name : '—';
      if (type === 'guardian_contacts') return [s.id, `${s.firstName} ${s.lastName}`, cname, s.guardian, s.guardianPhone];
      if (type === 'transport_students') return [s.id, `${s.firstName} ${s.lastName}`, cname, s.stop || '—', s.guardianPhone];
      return [s.id, `${s.firstName} ${s.lastName}`, cname, s.academicYear, s.transport ? 'Yes' : 'No'];
    });
    DataStore.logAudit(Auth.currentUser.id, 'EXPORT_LIST', 'StudentList', type, `Exported ${type} (${rows.length} rows) as ${fmt.toUpperCase()}`);
    if (fmt === 'csv') this.exportCsv(`confidential_${type}.csv`, headers, rows);
    else this.exportPdfSummary(`Confidential — ${type.replace('_', ' ')}`, 'Generated by SMIS Administration', headers, rows, true);
  }
});
