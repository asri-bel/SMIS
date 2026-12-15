/* ==========================================================
   FILE: js/pages/classes-staff.js
   PAGE: CLASSES & STAFF  (view id: classes)
   Sidebar: "Classes & Staff" | Roles: principal, admin
   Tabs for Classes, Teachers, Admin staff; add/edit/deactivate forms;
   assign teacher to class.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // ============ CLASSES, TEACHERS & ADMIN STAFF (UC2) ============
  renderClasses() {
    this._staffTab = 'classes';
    this.renderStaffAndClassesModule();
  },

  // Draws the staff page/section into #main-content.
  renderStaff() {
    this._staffTab = 'teachers';
    this.renderStaffAndClassesModule();
  },

  // Draws the staff and classes module page/section into #main-content.
  renderStaffAndClassesModule() {
    const d = DataStore.get();
    const isPrincipal = Auth.currentUser.role === 'principal';
    const q = (document.getElementById('cs-search')?.value || '').toLowerCase();

    let bodyHtml = '';
    if (this._staffTab === 'classes') {
      const rows = d.classes.filter(c => `${c.name} ${c.level} ${c.teacher} ${c.room}`.toLowerCase().includes(q));
      bodyHtml = `
        <div class="flex justify-between items-center mb-3 flex-wrap gap-2">
          <div class="flex gap-2">
            ${isPrincipal ? `<button type="button" class="btn btn-primary btn-sm" onclick="UI.openClassForm()">Add Class</button>` : ''}
            ${isPrincipal ? `<button type="button" class="btn btn-outline btn-sm" onclick="UI.openAssignTeacherModal()">Assign Teacher</button>` : ''}
          </div>
          <span class="text-xs text-slate-500">Deactivating blocks if students remain enrolled (E2).</span>
        </div>
        <table><thead><tr><th>Class</th><th>Level</th><th>Capacity</th><th>Teacher</th><th>Slot</th><th>Room</th><th>Status</th>${isPrincipal ? '<th>Actions</th>' : ''}</tr></thead><tbody>
          ${rows.map(c => {
            const stuCount = d.students.filter(s => s.classId === c.id).length;
            return `<tr class="${c.active === false ? 'row-warning' : ''}">
              <td><strong>${Security.esc(c.name)}</strong></td>
              <td>${Security.esc(c.level)}</td>
              <td>${stuCount} / ${c.capacity || 25}</td>
              <td>${Security.esc(c.teacher)}</td>
              <td>${Security.esc(c.scheduleSlot || '—')}</td>
              <td>${Security.esc(c.room)}</td>
              <td>${c.active !== false ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-warning">Inactive</span>'}</td>
              ${isPrincipal ? `<td class="table-actions">
                <button type="button" class="btn btn-outline btn-sm" onclick="UI.openClassForm('${c.id}')">Edit</button>
                ${c.active !== false ? `<button type="button" class="btn btn-danger btn-sm" onclick="UI.deactivateClass('${c.id}')">Deactivate</button>` : ''}
              </td>` : ''}
            </tr>`;
          }).join('')}
        </tbody></table>
      `;
    } else if (this._staffTab === 'teachers') {
      const rows = d.teachers.filter(t => `${t.name} ${t.subject} ${t.email}`.toLowerCase().includes(q));
      bodyHtml = `
        <div class="flex justify-between items-center mb-3 flex-wrap gap-2">
          <div class="flex gap-2">
            ${isPrincipal ? `<button type="button" class="btn btn-primary btn-sm" onclick="UI.openTeacherForm()">Add Teacher</button>` : ''}
            ${isPrincipal ? `<button type="button" class="btn btn-outline btn-sm" onclick="UI.openAssignTeacherModal()">Assign to Class</button>` : ''}
          </div>
        </div>
        <table><thead><tr><th>Name</th><th>Subject</th><th>Email</th><th>Assigned Classes</th><th>Slots</th><th>Status</th>${isPrincipal ? '<th>Actions</th>' : ''}</tr></thead><tbody>
          ${rows.map(t => {
            const cNames = (t.assignedClasses || []).map(cid => d.classes.find(c => c.id === cid)?.name || cid).join(', ') || '—';
            return `<tr class="${t.active === false ? 'row-warning' : ''}">
              <td><strong>${Security.esc(t.name)}</strong></td>
              <td>${Security.esc(t.subject)}</td>
              <td>${Security.esc(t.email)}</td>
              <td>${Security.esc(cNames)}</td>
              <td>${Security.esc((t.scheduleSlots || []).join(', ') || '—')}</td>
              <td>${t.active !== false ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-warning">Inactive</span>'}</td>
              ${isPrincipal ? `<td class="table-actions">
                <button type="button" class="btn btn-outline btn-sm" onclick="UI.openTeacherForm('${t.id}')">Edit</button>
                ${t.active !== false ? `<button type="button" class="btn btn-danger btn-sm" onclick="UI.deactivateTeacher('${t.id}')">Deactivate</button>` : ''}
              </td>` : ''}
            </tr>`;
          }).join('')}
        </tbody></table>
      `;
    } else {
      const rows = d.adminStaff.filter(st => `${st.name} ${st.department} ${st.roleTitle}`.toLowerCase().includes(q));
      bodyHtml = `
        <div class="flex justify-between items-center mb-3 flex-wrap gap-2">
          ${isPrincipal ? `<button type="button" class="btn btn-primary btn-sm" onclick="UI.openAdminStaffForm()">Add Staff</button>` : '<span></span>'}
        </div>
        <table><thead><tr><th>Name</th><th>Department</th><th>Role</th><th>Email</th><th>Status</th>${isPrincipal ? '<th>Actions</th>' : ''}</tr></thead><tbody>
          ${rows.map(st => `<tr class="${st.active === false ? 'row-warning' : ''}">
            <td><strong>${Security.esc(st.name)}</strong></td>
            <td>${Security.esc(st.department)}</td>
            <td>${Security.esc(st.roleTitle)}</td>
            <td>${Security.esc(st.email)}</td>
            <td>${st.active !== false ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-warning">Inactive</span>'}</td>
            ${isPrincipal ? `<td class="table-actions">
              <button type="button" class="btn btn-outline btn-sm" onclick="UI.openAdminStaffForm('${st.id}')">Edit</button>
              ${st.active !== false ? `<button type="button" class="btn btn-danger btn-sm" onclick="UI.deactivateAdminStaff('${st.id}')">Deactivate</button>` : ''}
            </td>` : ''}
          </tr>`).join('')}
        </tbody></table>
      `;
    }

    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Classes, Teachers &amp; Administrative Staff</h3>
          <input type="text" id="cs-search" class="form-control" style="width:220px;" placeholder="Filter records..." oninput="UI.renderStaffAndClassesModule()">
        </div>
        <div class="card-body">
          <div class="tab-bar">
            <button type="button" class="tab-btn ${this._staffTab === 'classes' ? 'active' : ''}" onclick="UI._staffTab='classes';UI.renderStaffAndClassesModule()">Classes</button>
            <button type="button" class="tab-btn ${this._staffTab === 'teachers' ? 'active' : ''}" onclick="UI._staffTab='teachers';UI.renderStaffAndClassesModule()">Teachers</button>
            <button type="button" class="tab-btn ${this._staffTab === 'staff' ? 'active' : ''}" onclick="UI._staffTab='staff';UI.renderStaffAndClassesModule()">Administrative Staff</button>
          </div>
          ${bodyHtml}
        </div>
      </div>
    `;
  },

  // Opens the "class" popup form.
  openClassForm(id = null) {
    const d = DataStore.get();
    const c = id ? d.classes.find(x => x.id === id) : null;
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>${c ? 'Edit Class' : 'Add Class'}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div id="cf-err"></div>
          <div class="form-row">
            <div class="form-group"><label>Class Name <span class="req-star">*</span></label><input id="cf-name" class="form-control" value="${Security.esc(c ? c.name : '')}" oninput="UI.syncClassFormBtn()"></div>
            <div class="form-group"><label>Level <span class="req-star">*</span></label><input id="cf-lvl" class="form-control" value="${Security.esc(c ? c.level : 'Grade 6')}" oninput="UI.syncClassFormBtn()"></div>
          </div>
          <div class="form-row-3">
            <div class="form-group"><label>Capacity <span class="req-star">*</span></label><input type="number" id="cf-cap" class="form-control" min="1" value="${c ? c.capacity || 25 : 25}" oninput="UI.syncClassFormBtn()"></div>
            <div class="form-group"><label>Room <span class="req-star">*</span></label><input id="cf-rm" class="form-control" value="${Security.esc(c ? c.room : '')}" oninput="UI.syncClassFormBtn()"></div>
            <div class="form-group"><label>Schedule Slot <span class="req-star">*</span></label><input id="cf-slt" class="form-control" value="${Security.esc(c ? c.scheduleSlot || 'Mon/Wed 08:00' : 'Mon/Wed 08:00')}" oninput="UI.syncClassFormBtn()"></div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" id="cf-save-btn" class="btn btn-primary" disabled onclick="UI.saveClass(${c ? `'${id}'` : 'null'})">Save Class</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    this.syncClassFormBtn();
  },

  // Enables the submit button only when the class form form is valid.
  syncClassFormBtn() {
    const n = document.getElementById('cf-name')?.value.trim();
    const l = document.getElementById('cf-lvl')?.value.trim();
    const cap = Number(document.getElementById('cf-cap')?.value);
    const rm = document.getElementById('cf-rm')?.value.trim();
    const slt = document.getElementById('cf-slt')?.value.trim();
    const btn = document.getElementById('cf-save-btn');
    if (btn) btn.disabled = !(n && l && cap > 0 && rm && slt);
  },

  // Validates the form, saves class in DataStore, writes audit/notification, refreshes page.
  saveClass(id) {
    const d = DataStore.get();
    const name = document.getElementById('cf-name').value.trim();
    const level = document.getElementById('cf-lvl').value.trim();
    const capacity = Number(document.getElementById('cf-cap').value);
    const room = document.getElementById('cf-rm').value.trim();
    const scheduleSlot = document.getElementById('cf-slt').value.trim();
    if (!name || !level || !capacity || !room || !scheduleSlot) return;

    this.confirmDialog('Save Class', `Save class "${name}"?`, async () => {
      const payload = { name, level, capacity, room, scheduleSlot };

      if (DataStore.online) {
        try {
          if (id) {
            await ApiClient.post('classes_staff.php', 'updateClass', { id, ...payload });
          } else {
            await ApiClient.post('classes_staff.php', 'createClass', payload);
          }
          await DataStore.refresh();
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
        document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
        this.renderStaffAndClassesModule();
        this.toast('Class saved.', 'success');
        return;
      }

      if (id) {
        const c = d.classes.find(x => x.id === id);
        Object.assign(c, { name, level, capacity, room, scheduleSlot });
        DataStore.logAudit(Auth.currentUser.id, 'UPDATE', 'Class', id, name);
      } else {
        const nc = { id: 'CLS' + String(d.classes.length + 1).padStart(3, '0'), name, level, teacher: 'Unassigned', academicYear: d.academicYears[1] || '2025-2026', room, capacity, scheduleSlot, active: true };
        d.classes.push(nc);
        DataStore.logAudit(Auth.currentUser.id, 'CREATE', 'Class', nc.id, name);
      }
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderStaffAndClassesModule();
      this.toast('Class saved.', 'success');
    });
  },

  // Deactivate class.
  deactivateClass(id) {
    const d = DataStore.get();
    const c = d.classes.find(x => x.id === id);
    const enrolled = d.students.filter(s => s.classId === id);
    if (enrolled.length) {
      this.toast(`Cannot deactivate ${c.name}: ${enrolled.length} student(s) enrolled (${enrolled.map(x => x.firstName + ' ' + x.lastName).join(', ')}).`, 'danger');
      return;
    }
    this.confirmDialog('Deactivate Class', `Deactivate ${c.name}? History will be preserved.`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('classes_staff.php', 'updateClass', { id, active: false });
          await DataStore.refresh();
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
        this.renderStaffAndClassesModule();
        this.toast('Class deactivated.', 'warning');
        return;
      }

      c.active = false;
      DataStore.logAudit(Auth.currentUser.id, 'DEACTIVATE', 'Class', id, c.name);
      DataStore.save();
      this.renderStaffAndClassesModule();
      this.toast('Class deactivated.', 'warning');
    }, 'Deactivate', 'btn-danger');
  },

  // Opens the "teacher" popup form.
  openTeacherForm(id = null) {
    const d = DataStore.get();
    const t = id ? d.teachers.find(x => x.id === id) : null;
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>${t ? 'Edit Teacher' : 'Add Teacher'}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="form-row">
            <div class="form-group"><label>Name <span class="req-star">*</span></label><input id="tf-name" class="form-control" value="${Security.esc(t ? t.name : '')}" oninput="UI.syncTeacherFormBtn()"></div>
            <div class="form-group"><label>Subject <span class="req-star">*</span></label><input id="tf-sub" class="form-control" value="${Security.esc(t ? t.subject : '')}" oninput="UI.syncTeacherFormBtn()"></div>
          </div>
          <div class="form-group"><label>Email <span class="req-star">*</span></label><input type="email" id="tf-em" class="form-control" value="${Security.esc(t ? t.email : '')}" oninput="UI.syncTeacherFormBtn()"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" id="tf-save-btn" class="btn btn-primary" disabled onclick="UI.saveTeacher(${t ? `'${id}'` : 'null'})">Save Teacher</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    this.syncTeacherFormBtn();
  },

  // Enables the submit button only when the teacher form form is valid.
  syncTeacherFormBtn() {
    const n = document.getElementById('tf-name')?.value.trim();
    const s = document.getElementById('tf-sub')?.value.trim();
    const e = document.getElementById('tf-em')?.value.trim();
    const btn = document.getElementById('tf-save-btn');
    if (btn) btn.disabled = !(n && s && Security.isValidEmail(e));
  },

  // Validates the form, saves teacher in DataStore, writes audit/notification, refreshes page.
  saveTeacher(id) {
    const d = DataStore.get();
    const name = document.getElementById('tf-name').value.trim();
    const subject = document.getElementById('tf-sub').value.trim();
    const email = document.getElementById('tf-em').value.trim();
    this.confirmDialog('Save Teacher', `Save teacher "${name}"?`, async () => {
      if (DataStore.online) {
        try {
          const payload = { name, subject, email };
          if (id) {
            await ApiClient.post('classes_staff.php', 'updateTeacher', { id, ...payload });
          } else {
            await ApiClient.post('classes_staff.php', 'createTeacher', payload);
          }
          await DataStore.refresh();
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
        document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
        this.renderStaffAndClassesModule();
        this.toast('Teacher saved.', 'success');
        return;
      }
      if (id) {
        const t = d.teachers.find(x => x.id === id);
        Object.assign(t, { name, subject, email });
        DataStore.logAudit(Auth.currentUser.id, 'UPDATE', 'Teacher', id, name);
      } else {
        const nt = { id: 'T' + String(d.teachers.length + 1).padStart(3, '0'), name, subject, email, assignedClasses: [], scheduleSlots: [], active: true };
        d.teachers.push(nt);
        DataStore.logAudit(Auth.currentUser.id, 'CREATE', 'Teacher', nt.id, name);
      }
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderStaffAndClassesModule();
      this.toast('Teacher saved.', 'success');
    });
  },

  // Deactivate teacher.
  deactivateTeacher(id) {
    const t = DataStore.get().teachers.find(x => x.id === id);
    this.confirmDialog('Deactivate Teacher', `Deactivate ${t.name}?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('classes_staff.php', 'updateTeacher', { id, active: false });
          await DataStore.refresh();
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
        this.renderStaffAndClassesModule();
        this.toast('Teacher deactivated.', 'warning');
        return;
      }
      t.active = false;
      DataStore.logAudit(Auth.currentUser.id, 'DEACTIVATE', 'Teacher', id, t.name);
      DataStore.save();
      this.renderStaffAndClassesModule();
      this.toast('Teacher deactivated.', 'warning');
    }, 'Deactivate', 'btn-danger');
  },

  // Opens the "admin staff" popup form.
  openAdminStaffForm(id = null) {
    const d = DataStore.get();
    const st = id ? d.adminStaff.find(x => x.id === id) : null;
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>${st ? 'Edit Staff Member' : 'Add Staff Member'}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="form-row">
            <div class="form-group"><label>Name <span class="req-star">*</span></label><input id="asf-name" class="form-control" value="${Security.esc(st ? st.name : '')}" oninput="UI.syncAdminStaffBtn()"></div>
            <div class="form-group"><label>Department <span class="req-star">*</span></label><input id="asf-dept" class="form-control" value="${Security.esc(st ? st.department : '')}" oninput="UI.syncAdminStaffBtn()"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Role Title <span class="req-star">*</span></label><input id="asf-role" class="form-control" value="${Security.esc(st ? st.roleTitle : '')}" oninput="UI.syncAdminStaffBtn()"></div>
            <div class="form-group"><label>Email <span class="req-star">*</span></label><input type="email" id="asf-em" class="form-control" value="${Security.esc(st ? st.email : '')}" oninput="UI.syncAdminStaffBtn()"></div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" id="asf-save-btn" class="btn btn-primary" disabled onclick="UI.saveAdminStaff(${st ? `'${id}'` : 'null'})">Save Staff</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    this.syncAdminStaffBtn();
  },

  // Enables the submit button only when the admin staff form is valid.
  syncAdminStaffBtn() {
    const n = document.getElementById('asf-name')?.value.trim();
    const dp = document.getElementById('asf-dept')?.value.trim();
    const rl = document.getElementById('asf-role')?.value.trim();
    const em = document.getElementById('asf-em')?.value.trim();
    const btn = document.getElementById('asf-save-btn');
    if (btn) btn.disabled = !(n && dp && rl && Security.isValidEmail(em));
  },

  // Validates the form, saves admin staff in DataStore, writes audit/notification, refreshes page.
  saveAdminStaff(id) {
    const d = DataStore.get();
    const name = document.getElementById('asf-name').value.trim();
    const department = document.getElementById('asf-dept').value.trim();
    const roleTitle = document.getElementById('asf-role').value.trim();
    const email = document.getElementById('asf-em').value.trim();
    this.confirmDialog('Save Staff Member', `Save "${name}"?`, async () => {
      if (DataStore.online) {
        try {
          const payload = { name, department, roleTitle, email };
          if (id) {
            await ApiClient.post('classes_staff.php', 'updateStaff', { id, ...payload });
          } else {
            await ApiClient.post('classes_staff.php', 'createStaff', payload);
          }
          await DataStore.refresh();
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
        document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
        this.renderStaffAndClassesModule();
        this.toast('Staff member saved.', 'success');
        return;
      }
      if (id) {
        const st = d.adminStaff.find(x => x.id === id);
        Object.assign(st, { name, department, roleTitle, email });
        DataStore.logAudit(Auth.currentUser.id, 'UPDATE', 'AdminStaff', id, name);
      } else {
        const nst = { id: 'STF' + String(d.adminStaff.length + 1).padStart(3, '0'), name, department, roleTitle, email, active: true };
        d.adminStaff.push(nst);
        DataStore.logAudit(Auth.currentUser.id, 'CREATE', 'AdminStaff', nst.id, name);
      }
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderStaffAndClassesModule();
      this.toast('Staff member saved.', 'success');
    });
  },

  // Deactivate admin staff.
  deactivateAdminStaff(id) {
    const st = DataStore.get().adminStaff.find(x => x.id === id);
    this.confirmDialog('Deactivate Staff', `Deactivate ${st.name}?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('classes_staff.php', 'updateStaff', { id, active: false });
          await DataStore.refresh();
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
        this.renderStaffAndClassesModule();
        this.toast('Staff deactivated.', 'warning');
        return;
      }
      st.active = false;
      DataStore.logAudit(Auth.currentUser.id, 'DEACTIVATE', 'AdminStaff', id, st.name);
      DataStore.save();
      this.renderStaffAndClassesModule();
      this.toast('Staff deactivated.', 'warning');
    }, 'Deactivate', 'btn-danger');
  },

  // Opens the "assign teacher" popup window.
  openAssignTeacherModal() {
    const d = DataStore.get();
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>Assign Teacher to Class (Schedule Conflict Check)</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div id="at-err"></div>
          <div class="form-group">
            <label>Teacher <span class="req-star">*</span></label>
            <select id="at-t" class="form-control">${d.teachers.filter(t => t.active !== false).map(t => `<option value="${t.id}">${Security.esc(t.name)} (${Security.esc(t.subject)})</option>`).join('')}</select>
          </div>
          <div class="form-group">
            <label>Class <span class="req-star">*</span></label>
            <select id="at-c" class="form-control">${d.classes.filter(c => c.active !== false).map(c => `<option value="${c.id}">${Security.esc(c.name)} — Slot: ${Security.esc(c.scheduleSlot || 'Mon/Wed 08:00')}</option>`).join('')}</select>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-primary" onclick="UI.saveTeacherAssignment()">Assign</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Validates the form, saves teacher assignment in DataStore, writes audit/notification, refreshes page.
  saveTeacherAssignment() {
    const d = DataStore.get();
    const t = d.teachers.find(x => x.id === document.getElementById('at-t').value);
    const c = d.classes.find(x => x.id === document.getElementById('at-c').value);
    const slot = c.scheduleSlot || 'Mon/Wed 08:00';
    const conflict = d.classes.some(other => other.id !== c.id && other.teacher === t.name && other.scheduleSlot === slot);
    if (conflict) {
      document.getElementById('at-err').innerHTML = `<div class="alert alert-danger"><strong>Schedule Conflict (E3):</strong> ${Security.esc(t.name)} is already assigned during <strong>${Security.esc(slot)}</strong>.</div>`;
      return;
    }
    this.confirmDialog('Confirm Assignment', `Assign ${t.name} to ${c.name} (${slot})?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('classes_staff.php', 'assignTeacher', { classId: c.id, teacherId: t.id });
          await DataStore.refresh();
        } catch (err) {
          if (document.getElementById('at-err')) {
            document.getElementById('at-err').innerHTML = `<div class="alert alert-danger">${Security.esc(err.message || 'Could not save.')}</div>`;
          } else {
            UI.toast(err.message || 'Could not save.', 'danger');
          }
          return;
        }
        document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
        this.renderStaffAndClassesModule();
        this.toast('Teacher assigned.', 'success');
        return;
      }
      c.teacher = t.name;
      t.assignedClasses = Array.from(new Set([...(t.assignedClasses || []), c.id]));
      t.scheduleSlots = Array.from(new Set([...(t.scheduleSlots || []), slot]));
      DataStore.logAudit(Auth.currentUser.id, 'ASSIGN_TEACHER', 'Class', c.id, `${t.name} assigned to ${c.name}`);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderStaffAndClassesModule();
      this.toast('Teacher assigned.', 'success');
    });
  }
});
