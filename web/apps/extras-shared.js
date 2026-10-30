export let api;
export function setExtrasApi(value) { api = value; }
export const ui = {tasks:'all', windows:{connected:false,busy:false,reconnecting:false,session:null,status:null,files:[],devices:[],transfers:[],tab:'shared',error:'',clipboard:'',noteId:null,path:''}, paint:{color:'#42684b',size:6,history:[],drawing:false}, agent:{busy:false,error:'',draft:'',showChats:true,loading:false,pickerOpen:false,step:0,attachments:[],attachOpen:false,operation:''}};
export const changed=()=>{api.persist();api.refresh('tasks');api.widgets?.();};
