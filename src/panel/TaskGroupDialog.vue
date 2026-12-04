<script setup lang="ts">
import { ref, nextTick, onMounted, onUnmounted } from 'vue'
import { useTaskGroups, type TaskGroup } from '../composables/useTaskGroups'
import { CATEGORY_COLORS, getCategoryColor, type CategoryColorId } from '../composables/useMemos'

const emit = defineEmits<{
  close: []
}>()

const { groups, addGroup, deleteGroup, renameGroup, recolorGroup } = useTaskGroups()

const editingId = ref<string | null>(null)
const editingName = ref('')
const editingColor = ref<CategoryColorId>('blue')
const newGroupName = ref('')
const newGroupColor = ref<CategoryColorId>('blue')
const showAddForm = ref(false)
const addInputRef = ref<HTMLInputElement | null>(null)
const editInputRef = ref<HTMLInputElement | null>(null)

function startEdit(group: TaskGroup) {
  showAddForm.value = false
  editingId.value = group.id
  editingName.value = group.name
  editingColor.value = group.color
  nextTick(() => {
    const el = Array.isArray(editInputRef.value) ? editInputRef.value[0] : editInputRef.value
    el?.focus()
    el?.select()
  })
}

function saveEdit() {
  if (!editingId.value) return
  const trimmed = editingName.value.trim()
  if (trimmed) {
    renameGroup(editingId.value, trimmed)
  }
  recolorGroup(editingId.value, editingColor.value)
  editingId.value = null
}

function cancelEdit() {
  editingId.value = null
}

function handleDelete(id: string) {
  if (editingId.value === id) editingId.value = null
  deleteGroup(id)
}

function startAdd() {
  editingId.value = null
  showAddForm.value = true
  newGroupName.value = ''
  newGroupColor.value = 'blue'
  nextTick(() => {
    addInputRef.value?.focus()
  })
}

function saveNewGroup() {
  const trimmed = newGroupName.value.trim()
  if (trimmed) {
    addGroup(trimmed, newGroupColor.value)
    showAddForm.value = false
    newGroupName.value = ''
    newGroupColor.value = 'blue'
  }
}

function cancelAdd() {
  showAddForm.value = false
  newGroupName.value = ''
  newGroupColor.value = 'blue'
}

function onBackdropClick(event: MouseEvent) {
  if (event.target === event.currentTarget) {
    emit('close')
  }
}

function onDialogKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  if (editingId.value) {
    cancelEdit()
  } else if (showAddForm.value) {
    cancelAdd()
  } else {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onDialogKeydown, true)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onDialogKeydown, true)
})
</script>

<template>
  <div class="dialog-backdrop" @click="onBackdropClick">
    <div class="dialog-container">
      <div class="dialog-header">
        <span class="dialog-title">管理分组</span>
        <button class="close-btn" @click="emit('close')" title="关闭"><span>✕</span></button>
      </div>

      <div class="dialog-body">
        <div class="group-list">
          <div
            v-for="group in groups"
            :key="group.id"
            class="group-item"
            :class="{ 'is-editing': editingId === group.id }"
          >
            <template v-if="editingId === group.id">
              <div class="edit-group-form">
                <div class="add-form-row">
                  <span
                    class="group-color-dot-preview"
                    :style="{ backgroundColor: getCategoryColor(editingColor).icon }"
                  />
                  <input
                    ref="editInputRef"
                    v-model="editingName"
                    class="edit-input"
                    placeholder="输入分组名称"
                    @keydown.enter.prevent="saveEdit"
                    @keydown.esc.stop.prevent="cancelEdit"
                  />
                </div>
                <div class="color-picker-row">
                  <span class="color-label">分组颜色：</span>
                  <div class="color-options">
                    <button
                      v-for="color in CATEGORY_COLORS"
                      :key="color.id"
                      class="color-option-btn"
                      :class="{ active: editingColor === color.id }"
                      :style="{ borderColor: editingColor === color.id ? color.icon : 'var(--v2-line)' }"
                      @click="editingColor = color.id"
                      type="button"
                      :title="color.id"
                    >
                      <span class="color-option-dot" :style="{ backgroundColor: color.icon }"></span>
                    </button>
                  </div>
                </div>
                <div class="add-form-actions">
                  <button class="form-btn confirm-btn" type="button" @click="saveEdit"><span>保存</span></button>
                  <button class="form-btn cancel-btn" type="button" @click="cancelEdit"><span>取消</span></button>
                </div>
              </div>
            </template>
            <template v-else>
              <button
                type="button"
                class="group-dot-btn"
                title="点击编辑名称与颜色"
                @click="startEdit(group)"
              >
                <span
                  class="group-color-dot"
                  :style="{ backgroundColor: getCategoryColor(group.color).icon }"
                />
              </button>
              <span class="group-name" @dblclick="startEdit(group)">{{ group.name }}</span>

              <div class="group-actions">
                <button
                  class="action-btn edit-btn"
                  type="button"
                  @click="startEdit(group)"
                  title="编辑名称与颜色"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                  </svg>
                </button>
                <button
                  class="action-btn delete-btn"
                  type="button"
                  @click="handleDelete(group.id)"
                  title="删除"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="3 6 5 6 21 6"/>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                  </svg>
                </button>
              </div>
            </template>
          </div>
        </div>

        <!-- Add Form -->
        <div v-if="showAddForm" class="add-group-form">
          <div class="add-form-row">
            <span
              class="group-color-dot-preview"
              :style="{ backgroundColor: getCategoryColor(newGroupColor).icon }"
            />
            <input
              ref="addInputRef"
              v-model="newGroupName"
              class="edit-input"
              placeholder="输入分组名称"
              @keydown.enter="saveNewGroup"
              @keydown.esc="cancelAdd"
            />
          </div>

          <div class="color-picker-row">
            <span class="color-label">选择颜色：</span>
            <div class="color-options">
              <button
                v-for="color in CATEGORY_COLORS"
                :key="color.id"
                class="color-option-btn"
                :class="{ active: newGroupColor === color.id }"
                :style="{ borderColor: newGroupColor === color.id ? color.icon : 'var(--v2-line)' }"
                @click="newGroupColor = color.id"
                type="button"
              >
                <span class="color-option-dot" :style="{ backgroundColor: color.icon }"></span>
              </button>
            </div>
          </div>

          <div class="add-form-actions">
            <button class="form-btn confirm-btn" @click="saveNewGroup"><span>确认</span></button>
            <button class="form-btn cancel-btn" @click="cancelAdd"><span>取消</span></button>
          </div>
        </div>

        <button v-else class="add-group-btn" @click="startAdd">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="12" y1="5" x2="12" y2="19"/>
            <line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
          <span>新建分组</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@reference "../styles.css";

.dialog-backdrop {
  position: fixed;
  inset: 0;
  border-radius: 22px;
  overflow: clip;
  background: color-mix(in srgb, #000 24%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  animation: fade-in 0.16s ease-out;
}

@keyframes fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

.dialog-container {
  width: 320px;
  max-height: 80vh;
  background: var(--v2-popover);
  border-radius: 12px;
  border: 1px solid var(--v2-line);
  box-shadow: 0 16px 40px var(--v2-shadow);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: slide-up 0.18s cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes slide-up {
  from {
    opacity: 0;
    transform: translate3d(0, 10px, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border-bottom: 1px solid var(--v2-line);;
}

.dialog-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--v2-ink);
}

.close-btn {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);;
  color: var(--v2-muted);
  font-size: 12px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.close-btn:hover {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
  color: var(--v2-ink);
}

.dialog-body {
  padding: 12px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.dialog-body::-webkit-scrollbar {
  width: 4px;
}

.dialog-body::-webkit-scrollbar-track {
  background: transparent;
}

.dialog-body::-webkit-scrollbar-thumb {
  background: var(--ui-hover);
  border-radius: 2px;
}

.group-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.group-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);
  transition: all 0.2s;
}

.group-item.is-editing {
  flex-direction: column;
  align-items: stretch;
  padding: 12px;
  border-color: color-mix(in srgb, var(--focus-color) 42%, var(--v2-line));
}

.edit-group-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
}

.group-dot-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
  flex-shrink: 0;
  transition: transform 0.15s ease, background 0.15s ease;
}

.group-dot-btn:hover {
  background: var(--ui-hover);
  transform: scale(1.1);
}

.group-item:hover {
  background: var(--ui-well);
  border-color: var(--v2-muted);
}

.group-color-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.group-name {
  flex: 1;
  font-size: 13px;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.action-btn {
  width: 24px;
  height: 24px;
  border-radius: 5px;
  background: transparent;
  border: 1px solid transparent;
  color: var(--v2-muted);
  font-size: 11px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  opacity: 0.62;
}

.group-item:hover .action-btn {
  opacity: 1;
}

.action-btn:hover {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
  color: var(--v2-ink);
}

.edit-btn:hover {
  color: var(--v2-accent);
}

.delete-btn:hover {
  color: var(--alert-color);
  background: color-mix(in srgb, var(--alert-color) 10%, transparent);
  border-color: color-mix(in srgb, var(--alert-color) 24%, transparent);
}

.edit-input {
  flex: 1;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);;
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 13px;
  color: var(--v2-ink);
  outline: none;
  transition: all 0.2s;
}

.edit-input:focus {
  border-color: color-mix(in srgb, var(--focus-color) 60%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--focus-color) 15%, transparent);
}

.edit-input::placeholder {
  color: var(--v2-muted);
}

/* Add Form */
.add-group-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
  border-radius: 8px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);;
  margin-top: 4px;
}

.add-form-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.group-color-dot-preview {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
  border: 2px solid var(--v2-line);;
}

.color-picker-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.color-label {
  font-size: 11px;
  color: var(--v2-muted);
  font-weight: 500;
}

.color-options {
  display: flex;
  gap: 6px;
}

.color-option-btn {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 2px solid var(--v2-line);;
  background: transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  padding: 0;
  flex-shrink: 0;
}

.color-option-btn:hover {
  border-color: var(--v2-secondary);
}

.color-option-btn.active {
  border-color: var(--v2-ink);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--v2-ink) 22%, transparent);
}

.color-option-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
}

.add-form-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 4px;
}

.form-btn {
  padding: 6px 14px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  border: 1px solid transparent;
}

.confirm-btn {
  background: color-mix(in srgb, var(--focus-color) 20%, transparent);
  border-color: color-mix(in srgb, var(--focus-color) 40%, transparent);
  color: var(--focus-color);
}

.confirm-btn:hover {
  background: color-mix(in srgb, var(--focus-color) 30%, transparent);
  border-color: color-mix(in srgb, var(--focus-color) 60%, transparent);
}

.cancel-btn {
  background: var(--ui-well);
  border-color: var(--v2-muted);
  color: var(--v2-secondary);
}

.cancel-btn:hover {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
  color: var(--v2-ink);
}

/* Add Button */
.add-group-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px;
  margin-top: 4px;
  border-radius: 8px;
  background: var(--ui-well);
  border: 1px dashed var(--v2-line);;
  color: var(--v2-muted);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s;
}

.add-group-btn:hover {
  background: var(--ui-well);
  border-color: var(--v2-muted);
  color: var(--v2-ink);
}
</style>
